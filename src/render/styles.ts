import type { DiagramTheme } from '@/theme';
import type { ClassDef, GraphEdge, GraphNode } from '@/core/types';

export interface ResolvedNodeStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  textColor: string;
  fontSize: number;
  opacity: number;
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function pick(styles: Record<string, string>, keys: string[]): string | undefined {
  for (const key of keys) {
    if (styles[key] !== undefined) return styles[key];
  }
  return undefined;
}

export function resolveNodeStyle(
  node: GraphNode,
  classDefs: ClassDef[],
  theme: DiagramTheme,
): ResolvedNodeStyle {
  const merged: Record<string, string> = {};
  for (const className of node.classes) {
    for (const def of classDefs) {
      if (def.name === className) Object.assign(merged, def.styles);
    }
  }
  Object.assign(merged, node.style);

  const fill = pick(merged, ['fill']) ?? theme.nodeFill;
  const stroke = pick(merged, ['stroke']) ?? theme.nodeStroke;
  const strokeWidth = parseNumber(pick(merged, ['stroke-width', 'strokeWidth']), 1.5);
  const textColor = pick(merged, ['color', 'textColor']) ?? theme.nodeText;
  const fontSize = parseNumber(pick(merged, ['font-size', 'fontSize']), 14);
  const opacity = parseNumber(pick(merged, ['opacity']), 1);
  const strokeDasharray = pick(merged, ['stroke-dasharray', 'strokeDasharray']);

  return {
    fill,
    stroke,
    strokeWidth,
    strokeDasharray,
    textColor,
    fontSize,
    opacity,
  };
}

export interface ResolvedEdgeStyle {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
}

export function resolveEdgeStyle(edge: GraphEdge, theme: DiagramTheme): ResolvedEdgeStyle {
  return {
    stroke: theme.edge,
    strokeWidth: edge.line === 'thick' ? 3 : 1.7,
    strokeDasharray: edge.line === 'dotted' ? '5 5' : undefined,
  };
}
