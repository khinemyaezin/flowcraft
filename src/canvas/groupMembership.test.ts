import { describe, expect, it } from 'vitest';
import { deepestSubgraphAt } from './groupMembership';
import type { LayoutSubgraph } from '@/layout/layout';

function box(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  parent?: string,
): LayoutSubgraph {
  return { id, title: id, parent, x, y, width, height };
}

describe('deepestSubgraphAt', () => {
  it('returns the subgraph under the point', () => {
    const groups = [box('a', 0, 0, 200, 100), box('b', 300, 0, 200, 100)];
    expect(deepestSubgraphAt(groups, { x: 50, y: 50 })).toBe('a');
    expect(deepestSubgraphAt(groups, { x: 350, y: 50 })).toBe('b');
  });

  it('returns undefined when the point is outside every subgraph', () => {
    const groups = [box('a', 0, 0, 200, 100)];
    expect(deepestSubgraphAt(groups, { x: 250, y: 50 })).toBeUndefined();
    expect(deepestSubgraphAt([], { x: 0, y: 0 })).toBeUndefined();
  });

  it('prefers the deepest nested subgraph containing the point', () => {
    const groups = [
      box('outer', 0, 0, 400, 300),
      box('inner', 100, 100, 200, 100, 'outer'),
      box('deep', 150, 120, 80, 50, 'inner'),
    ];
    expect(deepestSubgraphAt(groups, { x: 200, y: 150 })).toBe('deep');
    expect(deepestSubgraphAt(groups, { x: 350, y: 50 })).toBe('outer');
  });

  it('includes points on the box edge', () => {
    const groups = [box('a', 10, 10, 100, 50)];
    expect(deepestSubgraphAt(groups, { x: 10, y: 10 })).toBe('a');
    expect(deepestSubgraphAt(groups, { x: 110, y: 60 })).toBe('a');
  });
});
