import { describe, expect, it } from 'vitest';
import { parseDiagram } from '@/core/parser';
import { layoutDiagram } from '@/layout/layout';
import { diagramThemes } from '@/theme';
import { diagramToSvg } from './exportSvg';

function exportOf(source: string) {
  const parsed = parseDiagram(source);
  expect(parsed.valid).toBe(true);
  const layout = layoutDiagram(parsed.graph);
  const result = diagramToSvg(parsed.graph, layout, {
    theme: diagramThemes.light,
    title: 'Test diagram',
  });
  return { result, graph: parsed.graph, layout };
}

describe('SVG export', () => {
  it('renders class bodies and UML markers', () => {
    const { result } = exportOf(`classDiagram
      class Animal {
        +String name
        +eat()
      }
      class Dog
      Animal <|-- Dog
      Owner "1" --> "*" Dog : owns
    `);
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.svg).toContain('flowcraft-uml-triangle');
    expect(result.svg).toContain('marker-start="url(#flowcraft-uml-triangle)"');
    expect(result.svg).toContain('+String name');
    expect(result.svg).toContain('+eat()');
    expect(result.svg).toContain('owns');
  });

  it('renders state pseudo-states and composite boxes', () => {
    const { result } = exportOf(`stateDiagram-v2
      [*] --> Idle
      state Active {
        Running
        Paused
      }
      Idle --> Active : start
      Active --> [*]
    `);
    expect(result.svg).toContain('>Active<');
    expect(result.svg).toContain('flowcraft-arrow');
    expect(result.svg).toContain('start');
    const circles = result.svg.match(/<circle/g) ?? [];
    expect(circles.length).toBeGreaterThanOrEqual(3);
  });

  it('renders a sequence diagram with lifelines, messages and notes', () => {
    const { result } = exportOf(`sequenceDiagram
      participant Alice
      actor Bob
      Alice->>Bob: Hello
      Bob-->>Alice: Hi
      Note over Alice,Bob: Shared note
    `);
    expect(result.svg).toContain('flowcraft-seq-arrow');
    expect(result.svg).toContain('flowcraft-seq-open');
    expect(result.svg).toContain('Alice');
    expect(result.svg).toContain('Hello');
    expect(result.svg).toContain('Shared note');
    expect(result.svg).toContain('stroke-dasharray="5 5"');
  });

  it('renders <br/> and literal \\n line breaks in node and edge labels', () => {
    const { result } = exportOf(`flowchart LR
      A["First<br/>Second"] -->|One\\nTwo| B["Third\\nFourth"]
    `);
    expect(result.svg).toContain('>First</tspan>');
    expect(result.svg).toContain('>Second</tspan>');
    expect(result.svg).toContain('>One</tspan>');
    expect(result.svg).toContain('>Two</tspan>');
    expect(result.svg).toContain('>Third</tspan>');
    expect(result.svg).toContain('>Fourth</tspan>');
    expect(result.svg).not.toContain('\\n');
  });

  it('includes edge geometry that reaches a subgraph endpoint', () => {
    const { result } = exportOf(`flowchart LR
      A[Start] --> group
      subgraph group [Group]
        B[Inside]
      end
    `);
    expect(result.svg).toContain('>Group<');
    expect(result.svg).toMatch(/<path[^>]*d="M [^"]+ C [^"]+"/);
  });
});
