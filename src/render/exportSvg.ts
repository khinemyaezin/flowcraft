import type { EdgeHandlePin, GraphModel } from '@/core/types';
import type { LayoutResult } from '@/layout/layout';
import type { DiagramTheme } from '@/theme';
import {
  computeEdgeGeometry,
  pinnedSides,
  selfLoopGeometry,
  type Rect,
} from '@/layout/edge-routing';
import { resolveEdgeStyle, resolveNodeStyle } from './styles';
import { getShapeGeometry } from './shapeGeometry';
import { classSections, FONT_FAMILY, measureText, splitLabelLines } from '@/layout/measure';
import { sequenceToSvg } from './sequenceExport';

interface SvgExportOptions {
  theme: DiagramTheme;
  background?: boolean;
  margin?: number;
  title?: string;
  edgeHandles?: Record<string, EdgeHandlePin>;
}

export interface SvgExportResult {
  svg: string;
  width: number;
  height: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function attrs(values: Record<string, string | number | undefined>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => ` ${key}="${escapeXml(String(value))}"`)
    .join('');
}

function edgeLabelBox(label: string): {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
} {
  const lines = splitLabelLines(label).map((line) => line.trim());
  const lineHeight = 16;
  return {
    lines,
    width: Math.max(1, ...lines.map((line) => measureText(line, 12))) + 18,
    height: lines.length * lineHeight + 6,
    lineHeight,
  };
}

function nodeMarkup(
  node: LayoutResult['nodes'][number],
  graph: GraphModel,
  theme: DiagramTheme,
): string {
  const source = graph.nodes.find((item) => item.id === node.id);
  const style = source
    ? resolveNodeStyle(source, graph.classDefs, theme)
    : {
        fill: theme.nodeFill,
        stroke: theme.nodeStroke,
        strokeWidth: 1.5,
        strokeDasharray: undefined,
        textColor: theme.nodeText,
        fontSize: 14,
        opacity: 1,
      };
  const geometry = getShapeGeometry(node.shape, node.width, node.height);

  if (node.shape === 'class') {
    const sections = classSections(source?.members);
    const headerHeight =
      10 + sections.annotations.length * 15 + node.lines.length * 19 + 8;
    const attrsTop = headerHeight + 16;
    const methodDividerY = headerHeight + sections.attributes.length * 18 + 10;
    const methodsTop = methodDividerY + 14;
    const annotations = sections.annotations
      .map(
        (line, index) =>
          `<tspan x="${node.width / 2}" y="${10 + 12 + index * 15}">${escapeXml(line)}</tspan>`,
      )
      .join('');
    const title = node.lines
      .map(
        (line, index) =>
          `<tspan x="${node.width / 2}" y="${
            10 + sections.annotations.length * 15 + 14 + index * 19
          }">${escapeXml(line)}</tspan>`,
      )
      .join('');
    const attributes = sections.attributes
      .map(
        (line, index) =>
          `<tspan x="12" y="${attrsTop + index * 18}">${escapeXml(line)}</tspan>`,
      )
      .join('');
    const methods = sections.methods
      .map(
        (line, index) =>
          `<tspan x="12" y="${
            (sections.attributes.length > 0 ? methodsTop : headerHeight + 16) +
            index * 18
          }">${escapeXml(line)}</tspan>`,
      )
      .join('');
    const divider =
      sections.attributes.length > 0 && sections.methods.length > 0
        ? `<line${attrs({
            x1: 1,
            y1: methodDividerY,
            x2: node.width - 1,
            y2: methodDividerY,
            stroke: style.stroke,
            'stroke-width': 1,
            opacity: 0.65,
          })} />`
        : '';
    return `<g transform="translate(${node.x},${node.y})"><rect${attrs({
      x: 0.75,
      y: 0.75,
      width: Math.max(0, node.width - 1.5),
      height: Math.max(0, node.height - 1.5),
      rx: 3,
      fill: style.fill,
      stroke: style.stroke,
      'stroke-width': style.strokeWidth,
      'stroke-dasharray': style.strokeDasharray,
      opacity: style.opacity === 1 ? undefined : style.opacity,
    })} /><line${attrs({
      x1: 1,
      y1: headerHeight,
      x2: node.width - 1,
      y2: headerHeight,
      stroke: style.stroke,
      'stroke-width': 1,
      opacity: 0.85,
    })} /><text${attrs({
      'text-anchor': 'middle',
      'font-family': FONT_FAMILY,
      'font-size': 11,
      'font-style': 'italic',
      fill: style.textColor,
      opacity: 0.8,
    })}>${annotations}</text><text${attrs({
      'text-anchor': 'middle',
      'font-family': FONT_FAMILY,
      'font-size': 13.5,
      'font-weight': 600,
      fill: style.textColor,
    })}>${title}</text><text${attrs({
      'font-family': FONT_FAMILY,
      'font-size': 11.5,
      fill: style.textColor,
    })}>${attributes}</text>${divider}<text${attrs({
      'font-family': FONT_FAMILY,
      'font-size': 11.5,
      fill: style.textColor,
    })}>${methods}</text></g>`;
  }

  if (node.shape === 'stateStart' || node.shape === 'stateEnd') {
    const radius = Math.min(node.width, node.height) / 2 - 1.5;
    if (node.shape === 'stateStart') {
      return `<g transform="translate(${node.x},${node.y})"><circle${attrs({
        cx: node.width / 2,
        cy: node.height / 2,
        r: radius,
        fill: style.textColor,
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
      })} /></g>`;
    }
    return `<g transform="translate(${node.x},${node.y})"><circle${attrs({
      cx: node.width / 2,
      cy: node.height / 2,
      r: radius,
      fill: style.fill,
      stroke: style.stroke,
      'stroke-width': style.strokeWidth,
    })} /><circle${attrs({
      cx: node.width / 2,
      cy: node.height / 2,
      r: Math.min(node.width, node.height) / 2 - 7,
      fill: style.textColor,
    })} /></g>`;
  }

  let shape = '';
  if (geometry.kind === 'rect') {
    shape = `<rect${attrs({
      x: 0.75,
      y: 0.75,
      width: Math.max(0, node.width - 1.5),
      height: Math.max(0, node.height - 1.5),
      rx: geometry.rx,
      ...(style.fill ? { fill: style.fill } : {}),
      stroke: style.stroke,
      'stroke-width': style.strokeWidth,
      'stroke-dasharray': style.strokeDasharray,
      opacity: style.opacity === 1 ? undefined : style.opacity,
    })} />`;
  } else if (geometry.kind === 'ellipse') {
    shape = `<ellipse${attrs({
      cx: node.width / 2,
      cy: node.height / 2,
      rx: Math.max(0, node.width / 2 - 0.75),
      ry: Math.max(0, node.height / 2 - 0.75),
      fill: style.fill,
      stroke: style.stroke,
      'stroke-width': style.strokeWidth,
      'stroke-dasharray': style.strokeDasharray,
      opacity: style.opacity === 1 ? undefined : style.opacity,
    })} />`;
  } else if (geometry.kind === 'subroutine') {
    shape = [
      `<rect${attrs({
        x: 0.75,
        y: 0.75,
        width: Math.max(0, node.width - 1.5),
        height: Math.max(0, node.height - 1.5),
        rx: 3,
        fill: style.fill,
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
        'stroke-dasharray': style.strokeDasharray,
        opacity: style.opacity === 1 ? undefined : style.opacity,
      })} />`,
      `<line${attrs({
        x1: geometry.inset,
        y1: 1,
        x2: geometry.inset,
        y2: node.height - 1,
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
      })} />`,
      `<line${attrs({
        x1: node.width - geometry.inset,
        y1: 1,
        x2: node.width - geometry.inset,
        y2: node.height - 1,
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
      })} />`,
    ].join('');
  } else if (geometry.kind === 'cylinder') {
    shape = [
      `<path${attrs({
        d: geometry.d,
        fill: style.fill,
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
        'stroke-dasharray': style.strokeDasharray,
        opacity: style.opacity === 1 ? undefined : style.opacity,
      })} />`,
      `<path${attrs({
        d: geometry.cap,
        fill: 'none',
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
      })} />`,
    ].join('');
  } else {
    shape = `<path${attrs({
      d: geometry.d,
      fill: style.fill,
      stroke: style.stroke,
      'stroke-width': style.strokeWidth,
      'stroke-dasharray': style.strokeDasharray,
      opacity: style.opacity === 1 ? undefined : style.opacity,
    })} />`;
  }

  const lineHeight = Math.max(16, style.fontSize * 1.45);
  const total = node.lines.length * lineHeight;
  const firstY = node.height / 2 - total / 2 + lineHeight * 0.72;
  const text = node.lines
    .map(
      (line, index) =>
        `<tspan x="${node.width / 2}" y="${firstY + index * lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join('');

  return `<g transform="translate(${node.x},${node.y})">${shape}<text${attrs({
    x: node.width / 2,
    'text-anchor': 'middle',
    'font-family': FONT_FAMILY,
    'font-size': style.fontSize,
    'font-weight': 500,
    fill: style.textColor,
  })}>${text}</text></g>`;
}

export function diagramToSvg(
  graph: GraphModel,
  layout: LayoutResult,
  options: SvgExportOptions,
): SvgExportResult {
  if (graph.kind === 'sequence' && layout.sequence) {
    return sequenceToSvg(layout.sequence, options);
  }

  const { theme, background = false, margin = 36, title = 'Flowcraft diagram', edgeHandles } =
    options;

  let minX = layout.bounds.x;
  let minY = layout.bounds.y;
  let maxX = layout.bounds.x + layout.bounds.width;
  let maxY = layout.bounds.y + layout.bounds.height;

  const edgeGeometries = new Map<string, ReturnType<typeof computeEdgeGeometry>>();
  for (const edge of graph.edges) {
    const source = layout.rects.get(edge.source);
    const target = layout.rects.get(edge.target);
    if (!source || !target) continue;
    const geometry =
      edge.source === edge.target
        ? selfLoopGeometry(source)
        : computeEdgeGeometry(source, target, pinnedSides(edge, edgeHandles));
    edgeGeometries.set(edge.id, geometry);
    const labelBox = edge.label ? edgeLabelBox(edge.label) : null;
    const points = [
      { x: geometry.sourceX, y: geometry.sourceY },
      { x: geometry.targetX, y: geometry.targetY },
      { x: geometry.control1X, y: geometry.control1Y },
      { x: geometry.control2X, y: geometry.control2Y },
      ...(labelBox
        ? [
            {
              x: geometry.labelX - labelBox.width / 2,
              y: geometry.labelY - labelBox.height / 2,
            },
            {
              x: geometry.labelX + labelBox.width / 2,
              y: geometry.labelY + labelBox.height / 2,
            },
          ]
        : []),
    ];
    for (const point of points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }

  const width = Math.ceil(maxX - minX + margin * 2);
  const height = Math.ceil(maxY - minY + margin * 2);
  const offsetX = -minX + margin;
  const offsetY = -minY + margin;

  const defs = [
    `<marker id="flowcraft-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${theme.edge}" /></marker>`,
    `<marker id="flowcraft-uml-triangle" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 0 L 12 6 L 0 12 Z" fill="${theme.nodeFill}" stroke="${theme.edge}" stroke-width="1.2" /></marker>`,
    `<marker id="flowcraft-uml-diamond" viewBox="0 0 16 12" refX="15" refY="6" markerWidth="16" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 6 L 8 0 L 16 6 L 8 12 Z" fill="${theme.edge}" /></marker>`,
    `<marker id="flowcraft-uml-diamond-open" viewBox="0 0 16 12" refX="15" refY="6" markerWidth="16" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 6 L 8 0 L 16 6 L 8 12 Z" fill="${theme.nodeFill}" stroke="${theme.edge}" stroke-width="1.2" /></marker>`,
  ].join('');

  const subgraphMarkup = layout.subgraphs
    .map(
      (box) =>
        `<g class="subgraph">${`<rect${attrs({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          rx: 14,
          fill: theme.subgraphFill,
          stroke: theme.subgraphStroke,
          'stroke-width': 1,
        })} />`}<text${attrs({
          x: box.x + 14,
          y: box.y + 25,
          'font-family': FONT_FAMILY,
          'font-size': 12,
          'font-weight': 600,
          fill: theme.subgraphText,
        })}>${escapeXml(box.title)}</text></g>`,
    )
    .join('');

  const edgeMarkup = graph.edges
    .map((edge) => {
      const geometry = edgeGeometries.get(edge.id);
      if (!geometry) return '';
      const style = resolveEdgeStyle(edge, theme);
      const markerId = (
        marker: typeof edge.endMarker,
        enabled: boolean,
      ): string | undefined => {
        if (marker === 'triangle') return 'flowcraft-uml-triangle';
        if (marker === 'diamond') return 'flowcraft-uml-diamond';
        if (marker === 'diamondOpen') return 'flowcraft-uml-diamond-open';
        if (enabled || marker === 'arrow') return 'flowcraft-arrow';
        return undefined;
      };
      const endId = markerId(edge.endMarker, edge.endArrow);
      const startId = markerId(edge.startMarker, edge.startArrow);
      const markerEnd = endId ? ` marker-end="url(#${endId})"` : '';
      const markerStart = startId ? ` marker-start="url(#${startId})"` : '';
      return `<path${attrs({
        d: geometry.path,
        fill: 'none',
        stroke: style.stroke,
        'stroke-width': style.strokeWidth,
        'stroke-dasharray': style.strokeDasharray,
        'stroke-linecap': 'round',
      })}${markerStart}${markerEnd} />`;
    })
    .join('');

  const edgeLabelMarkup = graph.edges
    .map((edge) => {
      if (!edge.label) return '';
      const geometry = edgeGeometries.get(edge.id);
      if (!geometry) return '';
      const { lines, width, height, lineHeight } = edgeLabelBox(edge.label);
      const top = geometry.labelY - height / 2;
      const firstBaseline = top + 3 + 12;
      const text = lines
        .map(
          (line, index) =>
            `<tspan x="${geometry.labelX}" y="${firstBaseline + index * lineHeight}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      return `<g><rect${attrs({
        x: geometry.labelX - width / 2,
        y: top,
        width,
        height,
        rx: 7,
        fill: theme.edgeLabelBg,
      })} /><text${attrs({
        x: geometry.labelX,
        'text-anchor': 'middle',
        'font-family': FONT_FAMILY,
        'font-size': 12,
        fill: theme.edgeLabelText,
      })}>${text}</text></g>`;
    })
    .join('');

  const nodeMarkupAll = layout.nodes.map((node) => nodeMarkup(node, graph, theme)).join('');
  const bg = background
    ? `<rect width="100%" height="100%" fill="${theme.background}" />`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(
    title,
  )}"><title>${escapeXml(title)}</title><defs>${defs}</defs>${bg}<g transform="translate(${offsetX},${offsetY})">${subgraphMarkup}${edgeMarkup}${edgeLabelMarkup}${nodeMarkupAll}</g></svg>`;

  return { svg, width, height };
}
