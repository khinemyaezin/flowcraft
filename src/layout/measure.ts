export const FONT_FAMILY =
  'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
export const FONT_SIZE = 14;
export const LINE_HEIGHT = 20;
export const MAX_LABEL_WIDTH = 210;

let measureContext: CanvasRenderingContext2D | null | undefined;

function getContext(): CanvasRenderingContext2D | null {
  if (measureContext !== undefined) return measureContext;
  if (typeof document === 'undefined') {
    measureContext = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  measureContext = canvas.getContext('2d');
  return measureContext;
}

export function measureText(text: string, fontSize = FONT_SIZE, weight = 500): number {
  const ctx = getContext();
  if (ctx) {
    ctx.font = `${weight} ${fontSize}px ${FONT_FAMILY}`;
    return ctx.measureText(text).width;
  }
  let width = 0;
  for (const char of Array.from(text)) {
    width += /[^\x00-\x7F]/.test(char) ? fontSize : fontSize * 0.56;
  }
  return width;
}

function breakLongWord(word: string, maxWidth: number): string[] {
  const parts: string[] = [];
  let current = '';
  for (const char of Array.from(word)) {
    const next = current + char;
    if (current && measureText(next) > maxWidth) {
      parts.push(current);
      current = char;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** Explicit line breaks: Mermaid's <br/>, a literal backslash-n, or a real newline. */
const LABEL_BREAK_RE = /<br\s*\/?>|\\n|\r?\n/i;

export function splitLabelLines(label: string): string[] {
  return label.split(LABEL_BREAK_RE);
}

/** Word-wrap a Mermaid label, honouring explicit line breaks. */
export function wrapLabel(label: string, maxWidth = MAX_LABEL_WIDTH): string[] {
  const explicit = splitLabelLines(label);
  const lines: string[] = [];

  for (const segment of explicit) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureText(candidate) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = '';
      }
      if (measureText(word) <= maxWidth) {
        current = word;
      } else {
        const chunks = breakLongWord(word, maxWidth);
        lines.push(...chunks.slice(0, -1));
        current = chunks.at(-1) ?? '';
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

export interface NodeMetrics {
  width: number;
  height: number;
  lines: string[];
}

export interface ClassSections {
  annotations: string[];
  attributes: string[];
  methods: string[];
}

/** Split UML members into stereotype lines, attributes and methods. */
export function classSections(members: string[] = []): ClassSections {
  const annotations: string[] = [];
  const attributes: string[] = [];
  const methods: string[] = [];
  for (const raw of members) {
    const line = raw.trim();
    if (!line) continue;
    if (/^<<.*>>$/.test(line)) annotations.push(line);
    else if (line.includes('(')) methods.push(line);
    else attributes.push(line);
  }
  return { annotations, attributes, methods };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function measureNode(node: {
  label: string;
  shape: string;
  members?: string[];
}): NodeMetrics {
  if (node.shape === 'stateStart') return { lines: [''], width: 24, height: 24 };
  if (node.shape === 'stateEnd') return { lines: [''], width: 30, height: 30 };

  if (node.shape === 'class') {
    const titleLines = wrapLabel(node.label, 240);
    const sections = classSections(node.members);
    const titleWidth = Math.max(
      ...titleLines.map((line) => measureText(line)),
      ...sections.annotations.map((line) => measureText(line, 11.5)),
    );
    const memberWidth = Math.max(
      0,
      ...[...sections.attributes, ...sections.methods].map((line) =>
        measureText(line, 11.5),
      ),
    );
    const width = clamp(Math.max(172, titleWidth + 44, memberWidth + 30), 172, 420);
    const headerHeight = 10 + sections.annotations.length * 15 + titleLines.length * 19 + 8;
    const attributesHeight = sections.attributes.length
      ? sections.attributes.length * 18 + 10
      : 0;
    const methodsHeight = sections.methods.length ? sections.methods.length * 18 + 10 : 0;
    return {
      lines: titleLines,
      width,
      height: Math.max(54, headerHeight + attributesHeight + methodsHeight + 8),
    };
  }

  const lines = wrapLabel(node.label);
  const textWidth = Math.max(0, ...lines.map((line) => measureText(line)));
  const textHeight = Math.max(1, lines.length) * LINE_HEIGHT;

  switch (node.shape) {
    case 'diamond':
      return {
        lines,
        width: clamp(textWidth * 1.5 + 56, 128, 360),
        height: Math.max(76, textHeight * 1.7 + 34),
      };
    case 'circle': {
      const diameter = clamp(
        Math.max(88, textWidth + 40, textHeight + 40),
        88,
        240,
      );
      return { lines, width: diameter, height: diameter };
    }
    case 'stadium':
      return {
        lines,
        width: clamp(textWidth + 60, 116, 320),
        height: Math.max(48, textHeight + 26),
      };
    case 'subroutine':
      return {
        lines,
        width: clamp(textWidth + 56, 112, 320),
        height: Math.max(48, textHeight + 28),
      };
    case 'cylinder':
      return {
        lines,
        width: clamp(textWidth + 50, 110, 320),
        height: Math.max(58, textHeight + 40),
      };
    case 'hexagon':
      return {
        lines,
        width: clamp(textWidth + 72, 124, 330),
        height: Math.max(48, textHeight + 28),
      };
    case 'parallelogram':
      return {
        lines,
        width: clamp(textWidth + 72, 130, 330),
        height: Math.max(48, textHeight + 26),
      };
    case 'round':
      return {
        lines,
        width: clamp(textWidth + 44, 100, 310),
        height: Math.max(46, textHeight + 26),
      };
    case 'rect':
    default:
      return {
        lines,
        width: clamp(textWidth + 40, 100, 310),
        height: Math.max(46, textHeight + 26),
      };
  }
}
