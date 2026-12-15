import type {
  ClassDef,
  Diagnostic,
  DiagramKind,
  Direction,
  EdgeLineStyle,
  GraphEdge,
  GraphNode,
  GraphModel,
  NodeShape,
  ParseResult,
  Subgraph,
} from './types';
import { EMPTY_GRAPH } from './types';
import { parseClassDiagram } from './parseClass';
import { parseSequenceDiagram } from './parseSequence';
import { parseStateDiagram } from './parseState';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const ID_RE = /^[A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*/;
const DIRECTIONS: Direction[] = ['TB', 'TD', 'BT', 'LR', 'RL'];
const UNSUPPORTED_DIAGRAMS =
  /^(erDiagram|gantt|pie|mindmap|timeline|journey|gitGraph|quadrantChart|requirementDiagram|C4Context|sankey-beta|xychart-beta|block-beta|packet-beta|architecture-beta|kanban|radar-beta|treemap-beta)$/i;

function decodeEntities(value: string): string {
  return value
    .replace(/#quot;/g, '"')
    .replace(/#124;/g, '|')
    .replace(/#amp;/g, '&')
    .replace(/#lt;/g, '<')
    .replace(/#gt;/g, '>')
    .replace(/#39;/g, "'")
    .replace(/#35;/g, '#');
}

function skipHorizontal(line: string, pos: number): number {
  while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t')) pos += 1;
  return pos;
}

class LineError extends Error {
  col: number;
  constructor(message: string, col: number) {
    super(message);
    this.col = Math.max(1, col);
  }
}

interface RawNode {
  id: string;
  label?: string;
  shape: NodeShape;
  hasShape: boolean;
  classes: string[];
}

const SHAPE_DELIMS: { open: string; close: string; shape: NodeShape }[] = [
  { open: '[[', close: ']]', shape: 'subroutine' },
  { open: '((', close: '))', shape: 'circle' },
  { open: '([', close: '])', shape: 'stadium' },
  { open: '[(', close: ')]', shape: 'cylinder' },
  { open: '{{', close: '}}', shape: 'hexagon' },
  { open: '[/', close: '/]', shape: 'parallelogram' },
  { open: '[\\', close: '\\]', shape: 'parallelogram' },
  { open: '[', close: ']', shape: 'rect' },
  { open: '(', close: ')', shape: 'round' },
  { open: '{', close: '}', shape: 'diamond' },
];

interface EdgeOp {
  line: EdgeLineStyle;
  startArrow: boolean;
  endArrow: boolean;
  next: number;
}

const EDGE_OPS: {
  re: RegExp;
  line: EdgeLineStyle;
  startArrow: boolean;
  endArrow: boolean;
}[] = [
  { re: /^<-->/, line: 'solid', startArrow: true, endArrow: true },
  { re: /^<==>/, line: 'thick', startArrow: true, endArrow: true },
  { re: /^<--/, line: 'solid', startArrow: true, endArrow: false },
  { re: /^-\.+->/, line: 'dotted', startArrow: false, endArrow: true },
  { re: /^==+>/, line: 'thick', startArrow: false, endArrow: true },
  { re: /^-{2,}>/, line: 'solid', startArrow: false, endArrow: true },
  { re: /^-{2,}[ox]/, line: 'solid', startArrow: false, endArrow: true },
  { re: /^==+/, line: 'thick', startArrow: false, endArrow: false },
  { re: /^-\.+-/, line: 'dotted', startArrow: false, endArrow: false },
  { re: /^-{2,}/, line: 'solid', startArrow: false, endArrow: false },
  { re: /^o--o/, line: 'solid', startArrow: false, endArrow: false },
  { re: /^x--x/, line: 'solid', startArrow: false, endArrow: false },
];

function normalizeLongEdgeLabels(line: string): string {
  return line
    .replace(/\s--\s+([^|]+?)\s+-->/g, ' -->|$1|')
    .replace(/\s--\s+([^|]+?)\s+---(?=\s|$)/g, ' ---|$1|')
    .replace(/\s-\.\s+([^|]+?)\s+\.->/g, ' -.->|$1|')
    .replace(/\s==\s+([^|]+?)\s+==>/g, ' ==>|$1|')
    .replace(/\s==\s+([^|]+?)\s+===(?=\s|$)/g, ' ===|$1|');
}

/* ------------------------------------------------------------------ */
/* Node / edge scanning                                                */
/* ------------------------------------------------------------------ */

function readLabel(
  line: string,
  start: number,
  close: string,
): { label: string; next: number } {
  let p = skipHorizontal(line, start);
  if (line[p] === '"') {
    let q = p + 1;
    while (q < line.length) {
      if (line[q] === '"' && line[q - 1] !== '\\') break;
      q += 1;
    }
    if (q >= line.length) {
      throw new LineError('Missing closing quote in node label', p + 1);
    }
    let after = skipHorizontal(line, q + 1);
    if (!line.startsWith(close, after)) {
      throw new LineError(`Expected "${close}" after node label`, after + 1);
    }
    return { label: line.slice(p + 1, q), next: after + close.length };
  }
  const end = line.indexOf(close, p);
  if (end === -1) {
    throw new LineError(`Missing closing "${close}" for node label`, p + 1);
  }
  return { label: line.slice(p, end).trim(), next: end + close.length };
}

function readNodeRef(line: string, start: number): { node: RawNode; next: number } | null {
  const pos = skipHorizontal(line, start);
  const match = ID_RE.exec(line.slice(pos));
  if (!match) return null;
  const id = match[0];
  let next = pos + id.length;

  let shape: NodeShape = 'rect';
  let label: string | undefined;
  let hasShape = false;

  const afterId = skipHorizontal(line, next);
  for (const delim of SHAPE_DELIMS) {
    if (line.startsWith(delim.open, afterId)) {
      const parsed = readLabel(line, afterId + delim.open.length, delim.close);
      shape = delim.shape;
      label = decodeEntities(parsed.label);
      next = parsed.next;
      hasShape = true;
      break;
    }
  }

  const classes: string[] = [];
  let classPos = skipHorizontal(line, next);
  while (line.startsWith(':::', classPos)) {
    let q = classPos + 3;
    const startClass = q;
    while (q < line.length && !/[\s&]/.test(line[q])) q += 1;
    const raw = line.slice(startClass, q).trim();
    if (raw) {
      classes.push(...raw.split(',').map((c) => c.trim()).filter(Boolean));
    }
    classPos = skipHorizontal(line, q);
    next = q;
  }

  return {
    node: { id, label, shape, hasShape, classes },
    next,
  };
}

function readNodeGroup(
  line: string,
  start: number,
): { refs: RawNode[]; next: number } | null {
  let pos = start;
  const refs: RawNode[] = [];
  for (;;) {
    const parsed = readNodeRef(line, pos);
    if (!parsed) {
      return refs.length > 0 ? { refs, next: pos } : null;
    }
    refs.push(parsed.node);
    pos = parsed.next;
    const after = skipHorizontal(line, pos);
    if (line[after] === '&') {
      pos = after + 1;
      continue;
    }
    return { refs, next: pos };
  }
}

function readEdgeOp(line: string, start: number): EdgeOp | null {
  const pos = skipHorizontal(line, start);
  const rest = line.slice(pos);
  for (const op of EDGE_OPS) {
    const match = op.re.exec(rest);
    if (match) {
      return {
        line: op.line,
        startArrow: op.startArrow,
        endArrow: op.endArrow,
        next: pos + match[0].length,
      };
    }
  }
  return null;
}

interface ParsedEdge {
  source: string;
  target: string;
  label?: string;
  line: EdgeLineStyle;
  startArrow: boolean;
  endArrow: boolean;
}

function parseFlowStatement(
  line: string,
  lineNo: number,
): { nodes: RawNode[]; edges: ParsedEdge[] } {
  const normalized = normalizeLongEdgeLabels(line);
  const nodes: RawNode[] = [];
  const edges: ParsedEdge[] = [];
  const first = readNodeGroup(normalized, 0);
  if (!first || first.refs.length === 0) {
    throw new LineError('Expected a node id', 1);
  }
  nodes.push(...first.refs);
  let group = first.refs;
  let pos = first.next;

  for (;;) {
    pos = skipHorizontal(normalized, pos);
    if (pos >= normalized.length) break;
    const op = readEdgeOp(normalized, pos);
    if (!op) {
      const fragment = normalized.slice(pos).trim();
      throw new LineError(
        fragment
          ? `Unexpected "${fragment.length > 24 ? `${fragment.slice(0, 24)}…` : fragment}" — expected an edge like -->`
          : 'Unexpected character',
        pos + 1,
      );
    }
    pos = op.next;
    let label: string | undefined;
    let labelPos = skipHorizontal(normalized, pos);
    if (normalized[labelPos] === '|') {
      const end = normalized.indexOf('|', labelPos + 1);
      if (end === -1) {
        throw new LineError('Missing closing "|" for edge label', labelPos + 1);
      }
      label = decodeEntities(normalized.slice(labelPos + 1, end).trim());
      labelPos = end + 1;
      pos = labelPos;
    }

    const nextGroup = readNodeGroup(normalized, pos);
    if (!nextGroup || nextGroup.refs.length === 0) {
      throw new LineError('Expected a node after the edge', skipHorizontal(normalized, pos) + 1);
    }
    nodes.push(...nextGroup.refs);

    for (const source of group) {
      for (const target of nextGroup.refs) {
        edges.push({
          source: source.id,
          target: target.id,
          label,
          line: op.line,
          startArrow: op.startArrow,
          endArrow: op.endArrow,
        });
      }
    }
    group = nextGroup.refs;
    pos = nextGroup.next;
  }

  return { nodes, edges };
}

/* ------------------------------------------------------------------ */
/* Style parsing                                                       */
/* ------------------------------------------------------------------ */

function parseStyles(value: string): Record<string, string> {
  const styles: Record<string, string> = {};
  for (const part of value.split(',')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key && val) styles[key] = val;
  }
  return styles;
}

/* ------------------------------------------------------------------ */
/* Main parser                                                         */
/* ------------------------------------------------------------------ */

function firstStatement(lines: string[]): string | null {
  for (const rawLine of lines) {
    const commentAt = rawLine.indexOf('%%');
    const text = (commentAt >= 0 ? rawLine.slice(0, commentAt) : rawLine).trim();
    if (text) return text;
  }
  return null;
}

export function parseDiagram(source: string): ParseResult {
  const lines = source.split(/\r?\n/);
  const first = firstStatement(lines);
  if (!first) return parseFlowchartDiagram(lines);

  const token = first.split(/\s+/)[0];
  const lower = token.toLowerCase();
  if (lower === 'classdiagram') return parseClassDiagram(lines);
  if (lower === 'statediagram' || lower === 'statediagram-v2') return parseStateDiagram(lines);
  if (lower === 'sequencediagram') return parseSequenceDiagram(lines);
  if (lower === 'flowchart' || lower === 'graph') return parseFlowchartDiagram(lines);

  if (UNSUPPORTED_DIAGRAMS.test(token)) {
    return {
      graph: { ...EMPTY_GRAPH, direction: 'TD' },
      diagnostics: [
        {
          message:
            'Only flowchart, class, state, and sequence diagrams are supported in this editor.',
          line: 1,
          col: 1,
          severity: 'error',
        },
      ],
      valid: false,
    };
  }

  // Anything else is treated as a flowchart body missing its header, which
  // lets the parser report the missing header without losing the content.
  return parseFlowchartDiagram(lines);
}

function parseFlowchartDiagram(lines: string[]): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, GraphNode>();
  const nodeOrder: string[] = [];
  const autoCreated = new Set<string>();
  const edges: GraphEdge[] = [];
  const subgraphs: Subgraph[] = [];
  const subgraphOrder: string[] = [];
  const classDefs: ClassDef[] = [];
  const subgraphStack: string[] = [];
  const edgeCandidates: { edge: Omit<GraphEdge, 'id'>; line: number }[] = [];
  let direction: Direction = 'TD';
  let headerSeen = false;
  let edgeCounter = 0;
  let subgraphCounter = 0;

  const addDiag = (
    message: string,
    line: number,
    col: number,
    severity: Diagnostic['severity'] = 'error',
  ) => diagnostics.push({ message, line, col, severity });

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    const commentAt = rawLine.indexOf('%%');
    const withoutComment = commentAt >= 0 ? rawLine.slice(0, commentAt) : rawLine;
    const text = withoutComment.trim();
    if (!text) continue;

    const header = /^(flowchart|graph)(?:\s+([A-Za-z]{2}))?\s*$/i.exec(text);
    if (header) {
      if (headerSeen) {
        addDiag('Duplicate diagram header', lineNo, 1, 'warning');
      }
      headerSeen = true;
      if (header[2]) {
        const candidate = header[2].toUpperCase() as Direction;
        if (DIRECTIONS.includes(candidate)) {
          direction = candidate;
        } else {
          addDiag(`Unknown direction "${header[2]}", using TD`, lineNo, 1, 'warning');
        }
      }
      continue;
    }

    if (/^subgraph\b/i.test(text)) {
      const rest = text.replace(/^subgraph\b/i, '').trim();
      let id = '';
      let title = rest;
      const bracket = /^(.*?)\s*\[(.*)\]$/.exec(rest);
      if (bracket) {
        const candidate = bracket[1].trim();
        title = bracket[2].trim();
        if (candidate && ID_RE.test(candidate) && ID_RE.exec(candidate)?.[0] === candidate) {
          id = candidate;
        }
      } else if (rest && ID_RE.test(rest) && ID_RE.exec(rest)?.[0] === rest) {
        id = rest;
        title = rest;
      }
      if (!id) {
        subgraphCounter += 1;
        id = `sg_${subgraphCounter}`;
        while (nodes.has(id) || subgraphs.some((s) => s.id === id)) {
          subgraphCounter += 1;
          id = `sg_${subgraphCounter}`;
        }
      }
      if (title.startsWith('"') && title.endsWith('"') && title.length >= 2) {
        title = decodeEntities(title.slice(1, -1));
      }
      if (!title) {
        title = id;
        addDiag('Subgraph needs a title', lineNo, 1, 'warning');
      }
      if (subgraphs.some((s) => s.id === id)) {
        let suffix = 2;
        const base = id;
        while (subgraphs.some((s) => s.id === `${base}_${suffix}`)) suffix += 1;
        id = `${base}_${suffix}`;
        addDiag(`Duplicate subgraph id renamed to "${id}"`, lineNo, 1, 'warning');
      }
      const parent = subgraphStack.at(-1);
      subgraphs.push({ id, title, parent });
      subgraphOrder.push(id);
      subgraphStack.push(id);
      continue;
    }

    if (/^end$/i.test(text)) {
      if (subgraphStack.length === 0) {
        addDiag('"end" found without an open subgraph', lineNo, 1);
      } else {
        subgraphStack.pop();
      }
      continue;
    }

    const classDefMatch = /^classDef\s+([^\s]+)\s*(.*)$/i.exec(text);
    if (classDefMatch) {
      classDefs.push({
        name: classDefMatch[1],
        styles: parseStyles(classDefMatch[2]),
      });
      continue;
    }

    const classMatch = /^class\s+(.+?)\s+([^\s].*)$/i.exec(text);
    if (classMatch) {
      const ids = classMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
      const classNames = classMatch[2]
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const id of ids) {
        if (!nodes.has(id)) {
          nodes.set(id, {
            id,
            label: id,
            shape: 'rect',
            classes: [],
            style: {},
            parent: subgraphStack.at(-1),
          });
          nodeOrder.push(id);
          autoCreated.add(id);
        }
        const node = nodes.get(id)!;
        for (const name of classNames) {
          if (!node.classes.includes(name)) node.classes.push(name);
        }
      }
      continue;
    }

    const styleMatch = /^style\s+([^\s]+)\s+(.+)$/i.exec(text);
    if (styleMatch) {
      const id = styleMatch[1];
      if (!nodes.has(id)) {
        nodes.set(id, {
          id,
          label: id,
          shape: 'rect',
          classes: [],
          style: {},
          parent: subgraphStack.at(-1),
        });
        nodeOrder.push(id);
        autoCreated.add(id);
      }
      Object.assign(nodes.get(id)!.style, parseStyles(styleMatch[2]));
      continue;
    }

    if (/^(linkStyle|click)\b/i.test(text)) {
      addDiag(
        `"${text.split(/\s+/)[0]}" is not supported in this editor.`,
        lineNo,
        1,
        'warning',
      );
      continue;
    }

    if (/^(direction|accTitle|accDescr)\b/i.test(text)) {
      continue;
    }

    try {
      const parsed = parseFlowStatement(text, lineNo);
      const parent = subgraphStack.at(-1);

      for (const ref of parsed.nodes) {
        if (!nodes.has(ref.id)) {
          nodes.set(ref.id, {
            id: ref.id,
            label: ref.label ?? ref.id,
            shape: ref.shape,
            classes: [...ref.classes],
            style: {},
            parent,
          });
          nodeOrder.push(ref.id);
          if (!ref.hasShape) autoCreated.add(ref.id);
        } else {
          const node = nodes.get(ref.id)!;
          if (ref.hasShape) {
            node.label = ref.label ?? '';
            node.shape = ref.shape;
            autoCreated.delete(ref.id);
          }
          for (const cls of ref.classes) {
            if (!node.classes.includes(cls)) node.classes.push(cls);
          }
          if (!node.parent && parent) node.parent = parent;
        }
      }

      for (const edge of parsed.edges) {
        edgeCounter += 1;
        edgeCandidates.push({
          edge: {
            source: edge.source,
            target: edge.target,
            label: edge.label,
            line: edge.line,
            startArrow: edge.startArrow,
            endArrow: edge.endArrow,
          },
          line: lineNo,
        });
      }
    } catch (error) {
      if (error instanceof LineError) {
        addDiag(error.message, lineNo, error.col);
      } else {
        addDiag(
          error instanceof Error ? error.message : 'Unable to parse this line',
          lineNo,
          1,
        );
      }
    }
  }

  if (!headerSeen) {
    addDiag('Missing diagram header — add "flowchart TD" at the top', 1, 1, 'warning');
  }
  if (subgraphStack.length > 0) {
    addDiag('Subgraph is missing its closing "end"', lines.length, 1, 'warning');
  }

  const subgraphIds = new Set(subgraphs.map((s) => s.id));

  for (const candidate of edgeCandidates) {
    const { edge } = candidate;
    if (!nodes.has(edge.source) && !subgraphIds.has(edge.source)) {
      addDiag(`Unknown source "${edge.source}"`, candidate.line, 1, 'warning');
      continue;
    }
    if (!nodes.has(edge.target) && !subgraphIds.has(edge.target)) {
      addDiag(`Unknown target "${edge.target}"`, candidate.line, 1, 'warning');
      continue;
    }
    edges.push({
      id: `e_${edges.length + 1}`,
      ...edge,
    });
  }

  // A bare identifier that shares a subgraph id is a placeholder created while
  // reading an edge endpoint. The subgraph box itself is the real endpoint.
  for (const id of [...autoCreated]) {
    if (subgraphIds.has(id)) {
      nodes.delete(id);
      const idx = nodeOrder.indexOf(id);
      if (idx >= 0) nodeOrder.splice(idx, 1);
    }
  }

  const graph: GraphModel = {
    kind: 'flowchart',
    direction,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    subgraphs: subgraphOrder.map((id) => subgraphs.find((s) => s.id === id)!).filter(Boolean),
    classDefs,
  };

  return {
    graph,
    diagnostics,
    valid: !diagnostics.some((d) => d.severity === 'error'),
  };
}
