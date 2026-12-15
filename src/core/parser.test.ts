import { describe, expect, it } from 'vitest';
import { parseDiagram } from './parser';
import { serializeDiagram } from './serializer';
import type { GraphModel } from './types';

const base = `flowchart TD
  A[Start] --> B{Ready?}
  B -->|Yes| C[Ship it]
  B -->|No| D[Wait]
`;

function edgeSummary(graph: GraphModel) {
  return graph.edges.map((e) => `${e.source}->${e.target}${e.label ? `:${e.label}` : ''}`);
}

describe('flowchart parser', () => {
  it('parses a basic flowchart', () => {
    const result = parseDiagram(base);
    expect(result.valid).toBe(true);
    expect(result.graph.direction).toBe('TD');
    expect(result.graph.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(result.graph.nodes.find((n) => n.id === 'B')?.shape).toBe('diamond');
    expect(edgeSummary(result.graph)).toEqual(['A->B', 'B->C:Yes', 'B->D:No']);
  });

  it('parses every supported node shape', () => {
    const result = parseDiagram(`flowchart LR
      A[Rect]
      B(Round)
      C([Stadium])
      D[[Subroutine]]
      E[(Cylinder)]
      F((Circle))
      G{Diamond}
      H{{Hexagon}}
      I[/Parallelogram/]
    `);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const shapes = Object.fromEntries(result.graph.nodes.map((n) => [n.id, n.shape]));
    expect(shapes).toMatchObject({
      A: 'rect',
      B: 'round',
      C: 'stadium',
      D: 'subroutine',
      E: 'cylinder',
      F: 'circle',
      G: 'diamond',
      H: 'hexagon',
      I: 'parallelogram',
    });
  });

  it('supports labeled long-form edges, chaining and ampersand fan-out', () => {
    const result = parseDiagram(`flowchart LR
      A -- yes --> B
      B -. maybe .-> C
      C == absolutely ==> D
      D & E --> F & G
      H --- I
    `);
    expect(result.valid).toBe(true);
    const edges = edgeSummary(result.graph);
    expect(edges).toContain('A->B:yes');
    expect(edges).toContain('B->C:maybe');
    expect(edges).toContain('C->D:absolutely');
    expect(edges).toContain('D->F');
    expect(edges).toContain('D->G');
    expect(edges).toContain('E->F');
    expect(edges).toContain('E->G');
    expect(edges).toContain('H->I');
    expect(result.graph.edges.find((e) => e.source === 'B')?.line).toBe('dotted');
    expect(result.graph.edges.find((e) => e.source === 'C')?.line).toBe('thick');
  });

  it('supports inline shape classes and styles', () => {
    const result = parseDiagram(`flowchart TD
      A[Start]:::hot
      classDef hot fill:#fee,stroke:#f00,color:#900
      class A,B hot
      style B fill:#eef
      A --> B
    `);
    const a = result.graph.nodes.find((n) => n.id === 'A');
    const b = result.graph.nodes.find((n) => n.id === 'B');
    expect(a?.classes).toContain('hot');
    expect(b?.classes).toContain('hot');
    expect(b?.style.fill).toBe('#eef');
    expect(result.graph.classDefs[0]).toMatchObject({
      name: 'hot',
      styles: { fill: '#fee', stroke: '#f00', color: '#900' },
    });
  });

  it('parses subgraphs and nesting', () => {
    const result = parseDiagram(`flowchart TD
      A[Outside]
      subgraph ideas [Ideas]
        B[Idea one]
        subgraph deep [Deep]
          C[Idea two]
        end
      end
      B --> C
      A --> B
    `);
    expect(result.valid).toBe(true);
    expect(result.graph.subgraphs.map((s) => [s.id, s.title, s.parent])).toEqual([
      ['ideas', 'Ideas', undefined],
      ['deep', 'Deep', 'ideas'],
    ]);
    expect(result.graph.nodes.find((n) => n.id === 'B')?.parent).toBe('ideas');
    expect(result.graph.nodes.find((n) => n.id === 'C')?.parent).toBe('deep');
  });

  it('supports self loops and quoted labels with tricky characters', () => {
    const result = parseDiagram(`flowchart TD
      A["A (quoted) label"] --> A
      A --> B[Has #quot;quotes#quot; & pipes |here|]
    `);
    expect(result.valid).toBe(true);
    expect(result.graph.nodes[0].label).toBe('A (quoted) label');
    expect(edgeSummary(result.graph)).toEqual(['A->A', 'A->B']);
    expect(result.graph.nodes[1].label).toBe('Has "quotes" & pipes |here|');
  });

  it('serializes literal \\n line breaks as <br/>', () => {
    const first = parseDiagram(`flowchart LR
      A["First\\nSecond"] -->|One\\nTwo| B["Third\\nFourth"]
    `);
    expect(first.valid).toBe(true);
    expect(first.graph.nodes.find((node) => node.id === 'A')?.label).toBe('First\\nSecond');
    const printed = serializeDiagram(first.graph);
    expect(printed).toContain('A["First<br/>Second"]');
    expect(printed).toContain('|One<br/>Two|');
    const second = parseDiagram(printed);
    expect(second.graph.nodes.find((node) => node.id === 'A')?.label).toBe('First<br/>Second');
    expect(second.graph.edges[0].label).toBe('One<br/>Two');
  });

  it('reports a useful error for malformed nodes', () => {
    const result = parseDiagram(`flowchart TD
      A[Broken --> B
    `);
    expect(result.valid).toBe(false);
    expect(result.diagnostics[0].message).toMatch(/closing "\]"/);
    expect(result.diagnostics[0].line).toBe(2);
  });

  it('dispatches supported diagram types', () => {
    const classResult = parseDiagram('classDiagram\n  Animal <|-- Dog');
    expect(classResult.valid).toBe(true);
    expect(classResult.graph.kind).toBe('class');

    const stateResult = parseDiagram('stateDiagram-v2\n  [*] --> Idle');
    expect(stateResult.valid).toBe(true);
    expect(stateResult.graph.kind).toBe('state');

    const sequenceResult = parseDiagram('sequenceDiagram\n  Alice->>Bob: Hello');
    expect(sequenceResult.valid).toBe(true);
    expect(sequenceResult.graph.kind).toBe('sequence');
    expect(sequenceResult.graph.sequence?.events).toHaveLength(1);
  });

  it('rejects diagram types that are not implemented', () => {
    const result = parseDiagram('erDiagram\n  CUSTOMER ||--o{ ORDER : places');
    expect(result.valid).toBe(false);
    expect(result.diagnostics[0].message).toMatch(/Only flowchart, class, state, and sequence/);
    expect(result.graph.nodes).toEqual([]);
  });

  it('keeps parsing after a bad line', () => {
    const result = parseDiagram(`flowchart TD
      A --> 
      B --> C
    `);
    expect(result.diagnostics.some((d) => d.severity === 'error')).toBe(true);
    expect(result.graph.edges.some((e) => e.source === 'B' && e.target === 'C')).toBe(true);
  });

  it('round-trips through the serializer', () => {
    const first = parseDiagram(base);
    const printed = serializeDiagram(first.graph);
    const second = parseDiagram(printed);
    expect(second.valid).toBe(true);
    expect(second.graph.nodes).toEqual(first.graph.nodes);
    expect(second.graph.edges).toEqual(
      first.graph.edges.map((edge, index) => ({ ...edge, id: `e_${index + 1}` })),
    );
    expect(second.graph.direction).toBe(first.graph.direction);
  });

  it('round-trips subgraphs, classes and styles', () => {
    const source = `flowchart LR
      A[Start]
      subgraph group [Group]
        B[Inside] --> C[Also]
      end
      classDef accent fill:#123456,stroke:#abcdef
      class A,B accent
      style C color:#fff
    `;
    const first = parseDiagram(source);
    const second = parseDiagram(serializeDiagram(first.graph));
    expect(second.valid).toBe(true);
    expect(second.graph.nodes.map((n) => n.parent)).toEqual(first.graph.nodes.map((n) => n.parent));
    expect(second.graph.classDefs).toEqual(first.graph.classDefs);
    expect(second.graph.edges.length).toBe(first.graph.edges.length);
    const firstPrinted = serializeDiagram(first.graph);
    const secondPrinted = serializeDiagram(second.graph);
    expect(secondPrinted).toBe(firstPrinted);
  });
});
