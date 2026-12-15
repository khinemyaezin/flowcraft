import { describe, expect, it } from 'vitest';
import { parseDiagram } from '@/core/parser';
import { layoutDiagram } from '@/layout/layout';
import { diagramThemes } from '@/theme';
import type { EdgeHandlePin } from '@/core/types';
import { buildCanvasElements } from './buildCanvasElements';

function elementsOf(source: string, pins?: Record<string, EdgeHandlePin>) {
  const parsed = parseDiagram(source);
  expect(parsed.valid).toBe(true);
  return buildCanvasElements(parsed.graph, layoutDiagram(parsed.graph), diagramThemes.light, pins);
}

describe('canvas edge handles', () => {
  it('uses pinned connector sides', () => {
    const pins: Record<string, EdgeHandlePin> = {
      e_1: { source: 'A', target: 'B', sourceSide: 'top', targetSide: 'bottom' },
    };
    const { edges } = elementsOf('flowchart LR\n  A --> B\n', pins);
    expect(edges[0].sourceHandle).toBe('top');
    expect(edges[0].targetHandle).toBe('bottom');
    expect(edges[0].data?.sourceSide).toBe('top');
    expect(edges[0].data?.targetSide).toBe('bottom');
  });

  it('falls back to automatic sides for stale pins', () => {
    const pins: Record<string, EdgeHandlePin> = {
      e_1: { source: 'A', target: 'C', sourceSide: 'top', targetSide: 'bottom' },
    };
    const { edges } = elementsOf('flowchart LR\n  A --> B\n', pins);
    expect(edges[0].sourceHandle).toBe('right');
    expect(edges[0].targetHandle).toBe('left');
  });
});
