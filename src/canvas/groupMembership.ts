import type { LayoutSubgraph } from '@/layout/layout';
import type { Point } from '@/core/types';

function subgraphDepth(byId: Map<string, LayoutSubgraph>, id: string): number {
  let depth = 0;
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current?.parent && byId.has(current.parent) && !seen.has(current.parent)) {
    seen.add(current.parent);
    depth += 1;
    current = byId.get(current.parent);
  }
  return depth;
}

/**
 * Returns the most deeply nested subgraph whose box contains the point.
 * Dropping a node there reparents it into that group; dropping outside every
 * box removes it from its current group.
 */
export function deepestSubgraphAt(
  subgraphs: LayoutSubgraph[],
  point: Point,
): string | undefined {
  const byId = new Map(subgraphs.map((subgraph) => [subgraph.id, subgraph]));
  let match: string | undefined;
  let matchDepth = -1;
  for (const box of subgraphs) {
    if (
      point.x < box.x ||
      point.x > box.x + box.width ||
      point.y < box.y ||
      point.y > box.y + box.height
    ) {
      continue;
    }
    const depth = subgraphDepth(byId, box.id);
    if (depth > matchDepth) {
      match = box.id;
      matchDepth = depth;
    }
  }
  return match;
}
