import type { NodeShape } from '@/core/types';

export type ShapeGeometry =
  | { kind: 'rect'; rx: number }
  | { kind: 'ellipse' }
  | { kind: 'subroutine'; inset: number }
  | { kind: 'cylinder'; d: string; cap: string }
  | { kind: 'path'; d: string };

export function getShapeGeometry(
  shape: NodeShape | string,
  width: number,
  height: number,
): ShapeGeometry {
  switch (shape) {
    case 'class':
      return { kind: 'rect', rx: 3 };
    case 'stateStart':
    case 'stateEnd':
      return { kind: 'ellipse' };
    case 'round':
      return { kind: 'rect', rx: 14 };
    case 'stadium':
      return { kind: 'rect', rx: Math.min(28, height / 2) };
    case 'subroutine':
      return { kind: 'subroutine', inset: Math.min(10, width * 0.08) };
    case 'circle':
      return { kind: 'ellipse' };
    case 'diamond':
      return {
        kind: 'path',
        d: `M ${width / 2},0 L ${width},${height / 2} L ${width / 2},${height} L 0,${height / 2} Z`,
      };
    case 'hexagon': {
      const inset = Math.min(26, width * 0.14);
      return {
        kind: 'path',
        d: `M ${inset},0 L ${width - inset},0 L ${width},${height / 2} L ${
          width - inset
        },${height} L ${inset},${height} L 0,${height / 2} Z`,
      };
    }
    case 'parallelogram': {
      const offset = Math.min(24, width * 0.16);
      return {
        kind: 'path',
        d: `M ${offset},0 L ${width},0 L ${width - offset},${height} L 0,${height} Z`,
      };
    }
    case 'cylinder': {
      const cap = Math.min(14, height * 0.2);
      const top = cap;
      const bottom = height - cap;
      return {
        kind: 'cylinder',
        d: `M 0,${top} C 0,${top * 0.1} ${width},${top * 0.1} ${width},${top} L ${width},${bottom} C ${width},${
          height - cap * 0.1
        } 0,${height - cap * 0.1} 0,${bottom} Z`,
        cap: `M 0,${top} C 0,${top * 1.9} ${width},${top * 1.9} ${width},${top}`,
      };
    }
    case 'rect':
    default:
      return { kind: 'rect', rx: 8 };
  }
}
