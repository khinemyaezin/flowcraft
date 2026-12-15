import type { ConnectorSide, EdgeHandlePin, GraphEdge } from '@/core/types';

export type Side = ConnectorSide;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export function anchorPoint(rect: Rect, side: Side): Point {
  switch (side) {
    case 'top':
      return { x: rect.x + rect.width / 2, y: rect.y };
    case 'bottom':
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height };
    case 'left':
      return { x: rect.x, y: rect.y + rect.height / 2 };
    case 'right':
    default:
      return { x: rect.x + rect.width, y: rect.y + rect.height / 2 };
  }
}

function sideVector(side: Side): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
    default:
      return { x: 1, y: 0 };
  }
}

export function chooseSides(source: Rect, target: Rect): { source: Side; target: Side } {
  const sourceCx = source.x + source.width / 2;
  const sourceCy = source.y + source.height / 2;
  const targetCx = target.x + target.width / 2;
  const targetCy = target.y + target.height / 2;
  const dx = targetCx - sourceCx;
  const dy = targetCy - sourceCy;

  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy >= 0
      ? { source: 'bottom', target: 'top' }
      : { source: 'top', target: 'bottom' };
  }
  return dx >= 0
    ? { source: 'right', target: 'left' }
    : { source: 'left', target: 'right' };
}

export function isSide(value: unknown): value is Side {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}

/** Read a stored connector pin, ignoring pins whose endpoints no longer match. */
export function pinnedSides(
  edge: Pick<GraphEdge, 'id' | 'source' | 'target'>,
  pins: Record<string, EdgeHandlePin> | undefined,
): { source: Side; target: Side } | undefined {
  const pin = pins?.[edge.id];
  if (!pin || pin.source !== edge.source || pin.target !== edge.target) return undefined;
  if (!isSide(pin.sourceSide) || !isSide(pin.targetSide)) return undefined;
  return { source: pin.sourceSide, target: pin.targetSide };
}

export interface EdgeGeometry {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceSide: Side;
  targetSide: Side;
  /** Bezier control points; the curve stays inside their convex hull. */
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
  path: string;
  labelX: number;
  labelY: number;
}

function controlOffset(source: Point, target: Point): number {
  const distance = Math.hypot(target.x - source.x, target.y - source.y);
  return Math.max(36, Math.min(180, distance * 0.42));
}

export function bezierFromAnchors(
  sourceX: number,
  sourceY: number,
  sourceSide: Side,
  targetX: number,
  targetY: number,
  targetSide: Side,
): EdgeGeometry {
  const source = { x: sourceX, y: sourceY };
  const target = { x: targetX, y: targetY };
  const offset = controlOffset(source, target);
  const sourceDir = sideVector(sourceSide);
  const targetDir = sideVector(targetSide);
  const c1 = {
    x: source.x + sourceDir.x * offset,
    y: source.y + sourceDir.y * offset,
  };
  const c2 = {
    x: target.x + targetDir.x * offset,
    y: target.y + targetDir.y * offset,
  };
  const path = `M ${source.x},${source.y} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${target.x},${target.y}`;
  const labelX = (source.x + 3 * c1.x + 3 * c2.x + target.x) / 8;
  const labelY = (source.y + 3 * c1.y + 3 * c2.y + target.y) / 8;
  return {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceSide,
    targetSide,
    control1X: c1.x,
    control1Y: c1.y,
    control2X: c2.x,
    control2Y: c2.y,
    path,
    labelX,
    labelY,
  };
}

export function selfLoopGeometry(rect: Rect): EdgeGeometry {
  const start = { x: rect.x + rect.width, y: rect.y + rect.height * 0.32 };
  const end = { x: rect.x + rect.width, y: rect.y + rect.height * 0.68 };
  const reach = Math.max(52, Math.min(96, rect.height * 0.7));
  const c1 = { x: start.x + reach, y: rect.y - reach * 0.5 };
  const c2 = { x: end.x + reach, y: rect.y + rect.height + reach * 0.5 };
  const path = `M ${start.x},${start.y} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${end.x},${end.y}`;
  return {
    sourceX: start.x,
    sourceY: start.y,
    targetX: end.x,
    targetY: end.y,
    sourceSide: 'right',
    targetSide: 'right',
    control1X: c1.x,
    control1Y: c1.y,
    control2X: c2.x,
    control2Y: c2.y,
    path,
    labelX: rect.x + rect.width + reach * 0.8,
    labelY: rect.y + rect.height / 2,
  };
}

export function computeEdgeGeometry(
  source: Rect,
  target: Rect,
  sides: { source: Side; target: Side } = chooseSides(source, target),
): EdgeGeometry {
  if (
    Math.abs(source.x - target.x) < 0.5 &&
    Math.abs(source.y - target.y) < 0.5 &&
    Math.abs(source.width - target.width) < 0.5 &&
    Math.abs(source.height - target.height) < 0.5
  ) {
    return selfLoopGeometry(source);
  }
  const sourcePoint = anchorPoint(source, sides.source);
  const targetPoint = anchorPoint(target, sides.target);
  return bezierFromAnchors(
    sourcePoint.x,
    sourcePoint.y,
    sides.source,
    targetPoint.x,
    targetPoint.y,
    sides.target,
  );
}
