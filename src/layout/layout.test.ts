import { describe, expect, it } from 'vitest';
import { parseDiagram } from '@/core/parser';
import { layoutDiagram } from './layout';
import { measureNode, wrapLabel } from './measure';
import { chooseSides, computeEdgeGeometry, pinnedSides, selfLoopGeometry } from './edge-routing';

function layoutOf(source: string, options?: Parameters<typeof layoutDiagram>[1]) {
  const parsed = parseDiagram(source);
  expect(parsed.valid).toBe(true);
  return layoutDiagram(parsed.graph, options);
}

describe('label measurement', () => {
  it('wraps long text and honours explicit line breaks', () => {
    const lines = wrapLabel(
      'A rather long label that should wrap onto more than one line for the layout engine',
      160,
    );
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.length > 0)).toBe(true);
    expect(wrapLabel('First<br/>Second<br />Third')).toEqual(['First', 'Second', 'Third']);
    expect(wrapLabel('First\\nSecond\nThird<BR>Fourth')).toEqual([
      'First',
      'Second',
      'Third',
      'Fourth',
    ]);
  });

  it('grows diamonds and circles beyond a plain rectangle', () => {
    const rect = measureNode({ label: 'Decision', shape: 'rect' });
    const diamond = measureNode({ label: 'Decision', shape: 'diamond' });
    const circle = measureNode({ label: 'Decision', shape: 'circle' });
    expect(diamond.width).toBeGreaterThan(rect.width);
    expect(circle.width).toBe(circle.height);
  });
});

describe('dagre layout', () => {
  it('lays out a top-down flowchart', () => {
    const result = layoutOf(`flowchart TD
      A[Start] --> B[Middle]
      B --> C[End]
    `);
    const a = result.nodeMap.get('A')!;
    const b = result.nodeMap.get('B')!;
    const c = result.nodeMap.get('C')!;
    expect(b.y).toBeGreaterThan(a.y + a.height);
    expect(c.y).toBeGreaterThan(b.y + b.height);
    expect(result.bounds.width).toBeGreaterThan(0);
    expect(result.bounds.height).toBeGreaterThan(0);
  });

  it('lays out a left-to-right flowchart', () => {
    const result = layoutOf(`flowchart LR
      A[Start] --> B[Middle]
      B --> C[End]
    `);
    const a = result.nodeMap.get('A')!;
    const b = result.nodeMap.get('B')!;
    const c = result.nodeMap.get('C')!;
    expect(b.x).toBeGreaterThan(a.x + a.width);
    expect(c.x).toBeGreaterThan(b.x + b.width);
  });

  it('does not overlap sibling nodes', () => {
    const result = layoutOf(`flowchart TD
      A[Start] --> B[One]
      A --> C[Two]
      A --> D[Three]
      B --> E[End]
      C --> E
      D --> E
    `);
    const nodes = result.nodes;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX > 0 && overlapY > 0).toBe(false);
      }
    }
  });

  it('wraps members of a subgraph in a padded box', () => {
    const result = layoutOf(`flowchart TD
      A[Outside]
      subgraph group [Group]
        B[Inside] --> C[Also inside]
      end
      A --> B
    `);
    const box = result.subgraphs.find((item) => item.id === 'group')!;
    for (const id of ['B', 'C']) {
      const node = result.nodeMap.get(id)!;
      expect(node.x).toBeGreaterThanOrEqual(box.x);
      expect(node.y).toBeGreaterThanOrEqual(box.y);
      expect(node.x + node.width).toBeLessThanOrEqual(box.x + box.width);
      expect(node.y + node.height).toBeLessThanOrEqual(box.y + box.height);
    }
  });

  it('uses pinned positions when auto layout is disabled', () => {
    const result = layoutOf(
      `flowchart TD
        A[Start] --> B[End]
      `,
      { autoLayout: false, pins: { A: { x: 400, y: 120 }, B: { x: 40, y: 300 } } },
    );
    expect(result.nodeMap.get('A')).toMatchObject({ x: 400, y: 120 });
    expect(result.nodeMap.get('B')).toMatchObject({ x: 40, y: 300 });
  });

  it('ignores pinned positions when auto layout is enabled', () => {
    const result = layoutOf(
      `flowchart TD
        A[Start] --> B[End]
      `,
      { autoLayout: true, pins: { A: { x: 400, y: 120 } } },
    );
    expect(result.nodeMap.get('A')).not.toMatchObject({ x: 400, y: 120 });
  });
});

describe('diagram-kind layouts', () => {
  it('sizes class boxes by their members and routes class relations', () => {
    const parsed = parseDiagram(`classDiagram
      class Empty
      class Full {
        +String name
        +int age
        +eat()
      }
      Empty --> Full
    `);
    expect(parsed.valid).toBe(true);
    const result = layoutDiagram(parsed.graph);
    const empty = result.nodeMap.get('Empty')!;
    const full = result.nodeMap.get('Full')!;
    expect(full.height).toBeGreaterThan(empty.height);
    expect(result.rects.get('Empty')).toBeTruthy();
    expect(result.rects.get('Full')).toBeTruthy();
  });

  it('positions state pseudo-states and composite boxes', () => {
    const parsed = parseDiagram(`stateDiagram-v2
      [*] --> Idle
      state Active {
        Running
        Paused
      }
      Idle --> Active
      Active --> [*]
    `);
    expect(parsed.valid).toBe(true);
    const result = layoutDiagram(parsed.graph);
    const start = result.nodeMap.get('__start__')!;
    expect(start.width).toBe(24);
    expect(start.height).toBe(24);
    const box = result.subgraphs.find((subgraph) => subgraph.id === 'Active')!;
    for (const id of ['Running', 'Paused']) {
      const node = result.nodeMap.get(id)!;
      expect(node.x).toBeGreaterThanOrEqual(box.x);
      expect(node.y).toBeGreaterThanOrEqual(box.y);
      expect(node.x + node.width).toBeLessThanOrEqual(box.x + box.width);
    }
  });

  it('lays out sequence participants in order with messages below them', () => {
    const parsed = parseDiagram(`sequenceDiagram
      participant Alice
      participant Bob
      Alice->>Bob: Hello
      Bob-->>Alice: Hi
      Note over Alice,Bob: Shared
    `);
    expect(parsed.valid).toBe(true);
    const result = layoutDiagram(parsed.graph);
    const sequence = result.sequence!;
    expect(sequence.actors).toHaveLength(2);
    expect(sequence.actors[1].x).toBeGreaterThan(sequence.actors[0].x);
    expect(sequence.messages).toHaveLength(2);
    expect(sequence.messages[1].y).toBeGreaterThan(sequence.messages[0].y);
    expect(sequence.notes).toHaveLength(1);
    expect(sequence.width).toBeGreaterThan(0);
    expect(sequence.height).toBeGreaterThan(sequence.notes[0].y);
    expect(result.nodes).toEqual([]);
  });

  it('exposes subgraph boxes as edge endpoints', () => {
    const parsed = parseDiagram(`flowchart LR
      A --> group
      subgraph group [Group]
        B
        C
      end
    `);
    expect(parsed.valid).toBe(true);
    const result = layoutDiagram(parsed.graph);
    expect(result.rects.get('group')).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number),
      width: expect.any(Number),
      height: expect.any(Number),
    });
  });

  it('ranks subgraphs used as relationship endpoints', () => {
    const parsed = parseDiagram(`flowchart LR
      A[Start] --> group
      subgraph group [Group]
        B[Inside]
        C[Also inside]
      end
      group --> D[End]
    `);
    expect(parsed.valid).toBe(true);
    const result = layoutDiagram(parsed.graph);
    const a = result.nodeMap.get('A')!;
    const box = result.subgraphs.find((subgraph) => subgraph.id === 'group')!;
    const d = result.nodeMap.get('D')!;
    expect(a.x).toBeLessThan(box.x);
    expect(d.x).toBeGreaterThan(box.x + box.width);
  });
});

describe('edge routing', () => {
  it('picks sides based on the relative node positions', () => {
    const source = { x: 0, y: 0, width: 100, height: 50 };
    const below = { x: 0, y: 200, width: 100, height: 50 };
    const right = { x: 300, y: 0, width: 100, height: 50 };

    expect(chooseSides(source, below)).toEqual({ source: 'bottom', target: 'top' });
    expect(chooseSides(source, right)).toEqual({ source: 'right', target: 'left' });
    expect(chooseSides(below, source)).toEqual({ source: 'top', target: 'bottom' });
  });

  it('produces a cubic path and midpoint label', () => {
    const geometry = computeEdgeGeometry(
      { x: 0, y: 0, width: 100, height: 50 },
      { x: 40, y: 200, width: 100, height: 50 },
    );
    expect(geometry.path).toMatch(/^M .* C .* .* .*$/);
    expect(geometry.labelY).toBeGreaterThan(0);
    expect(geometry.labelY).toBeLessThan(250);
  });

  it('honours manually pinned connector sides', () => {
    const source = { x: 0, y: 0, width: 100, height: 50 };
    const target = { x: 300, y: 0, width: 100, height: 50 };
    const auto = computeEdgeGeometry(source, target);
    expect(auto.sourceSide).toBe('right');
    expect(auto.targetSide).toBe('left');

    const pinned = computeEdgeGeometry(source, target, { source: 'top', target: 'bottom' });
    expect(pinned.sourceSide).toBe('top');
    expect(pinned.sourceX).toBe(50);
    expect(pinned.sourceY).toBe(0);
    expect(pinned.targetSide).toBe('bottom');
    expect(pinned.targetX).toBe(350);
    expect(pinned.targetY).toBe(50);
  });

  it('ignores pins for different endpoints or invalid sides', () => {
    const edge = { id: 'e_1', source: 'A', target: 'B' };
    const pins = {
      e_1: { source: 'A', target: 'B', sourceSide: 'top' as const, targetSide: 'bottom' as const },
    };
    expect(pinnedSides(edge, pins)).toEqual({ source: 'top', target: 'bottom' });
    expect(pinnedSides({ ...edge, target: 'C' }, pins)).toBeUndefined();
    expect(
      pinnedSides(edge, {
        e_1: { ...pins.e_1, sourceSide: 'sideways' as never },
      }),
    ).toBeUndefined();
  });

  it('routes self loops outside the node', () => {
    const geometry = selfLoopGeometry({ x: 0, y: 0, width: 120, height: 60 });
    expect(geometry.sourceX).toBe(120);
    expect(geometry.targetX).toBe(120);
    expect(geometry.labelX).toBeGreaterThan(120);
  });
});
