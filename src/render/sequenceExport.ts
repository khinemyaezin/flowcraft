import type { DiagramTheme } from '@/theme';
import type { SequenceLayout } from '@/layout/sequenceLayout';
import { measureText, wrapLabel } from '@/layout/measure';

interface SequenceExportOptions {
  theme: DiagramTheme;
  background?: boolean;
  margin?: number;
  title?: string;
}

export interface SequenceExportResult {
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

export function sequenceToSvg(
  layout: SequenceLayout,
  options: SequenceExportOptions,
): SequenceExportResult {
  const { theme, background = false, margin = 36, title = 'Flowcraft sequence diagram' } = options;
  const width = Math.ceil(layout.width + margin * 2);
  const height = Math.ceil(layout.height + margin * 2);
  const lifelineBottom = layout.height - 38;

  const defs = [
    `<marker id="flowcraft-seq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 0 L 10 5 L 0 10 Z" fill="${theme.edge}" /></marker>`,
    `<marker id="flowcraft-seq-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 0 L 10 5 L 0 10" fill="none" stroke="${theme.edge}" stroke-width="1.4" /></marker>`,
    `<marker id="flowcraft-seq-cross" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 0 L 10 10 M 10 0 L 0 10" fill="none" stroke="${theme.edge}" stroke-width="1.5" /></marker>`,
  ].join('');

  const actorMarkup = layout.actors
    .map((actor) => {
      const lines = wrapLabel(actor.label, actor.width - 18);
      const centerX = actor.x + actor.width / 2;
      const lifeline = `<line${attrs({
        x1: centerX,
        y1: actor.y + actor.height + 8,
        x2: centerX,
        y2: lifelineBottom,
        stroke: theme.nodeStroke,
        'stroke-width': 1.1,
        'stroke-dasharray': '5 5',
        opacity: 0.8,
      })} />`;
      if (actor.kind === 'participant') {
        const text = lines
          .map(
            (line, index) =>
              `<tspan x="${centerX}" y="${
                actor.y +
                actor.height / 2 -
                ((lines.length - 1) * 16) / 2 +
                5 +
                index * 16
              }">${escapeXml(line)}</tspan>`,
          )
          .join('');
        return `${lifeline}<g><rect${attrs({
          x: actor.x,
          y: actor.y,
          width: actor.width,
          height: actor.height,
          rx: 7,
          fill: theme.nodeFill,
          stroke: theme.nodeStroke,
          'stroke-width': 1.5,
        })} /><text${attrs({
          'text-anchor': 'middle',
          'font-family': 'Inter, ui-sans-serif, system-ui, sans-serif',
          'font-size': 13,
          'font-weight': 500,
          fill: theme.nodeText,
        })}>${text}</text></g>`;
      }
      const figure = [
        `<circle${attrs({
          cx: centerX,
          cy: actor.y + 8,
          r: 5.5,
          fill: theme.nodeFill,
          stroke: theme.nodeStroke,
          'stroke-width': 1.5,
        })} />`,
        `<line${attrs({ x1: centerX, y1: actor.y + 13, x2: centerX, y2: actor.y + 27, stroke: theme.nodeStroke, 'stroke-width': 1.5 })} />`,
        `<line${attrs({ x1: centerX - 8, y1: actor.y + 18, x2: centerX + 8, y2: actor.y + 18, stroke: theme.nodeStroke, 'stroke-width': 1.5 })} />`,
        `<line${attrs({ x1: centerX, y1: actor.y + 27, x2: centerX - 7, y2: actor.y + 36, stroke: theme.nodeStroke, 'stroke-width': 1.5 })} />`,
        `<line${attrs({ x1: centerX, y1: actor.y + 27, x2: centerX + 7, y2: actor.y + 36, stroke: theme.nodeStroke, 'stroke-width': 1.5 })} />`,
      ].join('');
      const text = lines
        .map(
          (line, index) =>
            `<tspan x="${centerX}" y="${actor.y + 50 + index * 16}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      return `${lifeline}${figure}<text${attrs({
        'text-anchor': 'middle',
        'font-family': 'Inter, ui-sans-serif, system-ui, sans-serif',
        'font-size': 13,
        'font-weight': 500,
        fill: theme.nodeText,
      })}>${text}</text>`;
    })
    .join('');

  const messageMarkup = layout.messages
    .map((message) => {
      const markerId =
        message.arrow === 'none'
          ? undefined
          : message.arrow === 'cross'
            ? 'flowcraft-seq-cross'
            : message.arrow === 'open'
              ? 'flowcraft-seq-open'
              : 'flowcraft-seq-arrow';
      const path = message.self
        ? `M ${message.sourceX},${message.y - 6} C ${message.sourceX + 84},${message.y - 42} ${message.sourceX + 84},${message.y + 42} ${message.sourceX + 8},${message.y + 6}`
        : `M ${message.sourceX},${message.y} L ${message.targetX},${message.y}`;
      const labelWidth = Math.max(
        20,
        ...message.labelLines.map((line) => measureText(line, 11.5) + 14),
      );
      const labelTop =
        message.labelY - (message.labelLines.length - 1) * 16 - 13;
      const lines = message.labelLines
        .map(
          (line, index) =>
            `<tspan x="${message.labelX}" y="${message.labelY - (message.labelLines.length - 1 - index) * 16}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      return [
        `<path${attrs({
          d: path,
          fill: 'none',
          stroke: theme.edge,
          'stroke-width': 1.5,
          'stroke-dasharray': message.line === 'dotted' ? '5 5' : undefined,
          'marker-end': markerId ? `url(#${markerId})` : undefined,
        })} />`,
        `<rect${attrs({
          x: message.labelX - labelWidth / 2,
          y: labelTop,
          width: labelWidth,
          height: message.labelLines.length * 16 + 4,
          rx: 5,
          fill: theme.edgeLabelBg,
          opacity: 0.94,
        })} />`,
        `<text${attrs({
          'text-anchor': 'middle',
          'font-family': 'Inter, ui-sans-serif, system-ui, sans-serif',
          'font-size': 11.5,
          'font-weight': 550,
          fill: theme.edgeLabelText,
        })}>${lines}</text>`,
      ].join('');
    })
    .join('');

  const noteMarkup = layout.notes
    .map((note) => {
      const lines = note.lines
        .map(
          (line, index) =>
            `<tspan x="${note.x + 12}" y="${note.y + 19 + index * 16}">${escapeXml(line)}</tspan>`,
        )
        .join('');
      return [
        `<rect${attrs({
          x: note.x,
          y: note.y,
          width: note.width,
          height: note.height,
          rx: 6,
          fill: theme.accentSoft,
          stroke: theme.accent,
          'stroke-width': 1.2,
        })} />`,
        `<path${attrs({
          d: `M ${note.x + note.width - 14},${note.y} L ${note.x + note.width},${note.y + 14} L ${note.x + note.width - 14},${note.y + 14} Z`,
          fill: theme.background,
          opacity: 0.55,
        })} />`,
        `<text${attrs({
          'font-family': 'Inter, ui-sans-serif, system-ui, sans-serif',
          'font-size': 11.5,
          fill: theme.nodeText,
        })}>${lines}</text>`,
      ].join('');
    })
    .join('');

  const bg = background
    ? `<rect width="100%" height="100%" fill="${theme.background}" />`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(
    title,
  )}"><title>${escapeXml(title)}</title><defs>${defs}</defs>${bg}<g transform="translate(${margin},${margin})">${actorMarkup}${messageMarkup}${noteMarkup}</g></svg>`;

  return { svg, width, height };
}
