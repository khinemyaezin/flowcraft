import type {
  ClassDef,
  Diagnostic,
  Direction,
  EdgeMarker,
  GraphEdge,
  GraphModel,
  GraphNode,
  ParseResult,
} from './types';
import { decodeEntities, LineError, stripComment, unquote } from './syntax';

const DIRECTIONS: Direction[] = ['TB', 'TD', 'BT', 'LR', 'RL'];

const RELATION_RE =
  /^(.+?)\s*(<\|--|--\|>|<\|\.\.|\.\.\|>|\*--|--\*|o--|--o|<--|-->|<\.\.|\.\.>|--|\.\.)\s*(.+)$/;
const RELATION_LABEL_RE = /^(.*?)\s+:\s+(.+)$/;

interface RelationParts {
  source: string;
  target: string;
  relation: string;
  label?: string;
  line: 'solid' | 'dotted';
  startMarker?: EdgeMarker;
  endMarker?: EdgeMarker;
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
}

function markerForStart(relation: string): EdgeMarker | undefined {
  if (relation.startsWith('<|')) return 'triangle';
  if (relation.startsWith('*')) return 'diamond';
  if (relation.startsWith('o')) return 'diamondOpen';
  if (relation.startsWith('<')) return 'arrow';
  return undefined;
}

function markerForEnd(relation: string): EdgeMarker | undefined {
  if (relation.endsWith('|>')) return 'triangle';
  if (relation.endsWith('*')) return 'diamond';
  if (relation.endsWith('o')) return 'diamondOpen';
  if (relation.endsWith('>')) return 'arrow';
  return undefined;
}

function parseEndpoint(
  raw: string,
  side: 'source' | 'target',
): { id: string; multiplicity?: string } {
  let value = raw.trim();
  let multiplicity: string | undefined;
  if (side === 'source') {
    const match = /^(.*?)\s+"([^"]*)"$/.exec(value);
    if (match) {
      value = match[1].trim();
      multiplicity = match[2].trim() || undefined;
    }
  } else {
    const leading = /^"([^"]*)"\s+(.+)$/.exec(value);
    if (leading) {
      multiplicity = leading[1].trim() || undefined;
      value = leading[2].trim();
    } else {
      const trailing = /^(.*?)\s+"([^"]*)"$/.exec(value);
      if (trailing) {
        value = trailing[1].trim();
        multiplicity = trailing[2].trim() || undefined;
      }
    }
  }
  return { id: normalizeClassName(value), multiplicity };
}

function parseRelation(text: string): RelationParts | null {
  const labelMatch = RELATION_LABEL_RE.exec(text);
  const body = labelMatch ? labelMatch[1] : text;
  const label = labelMatch?.[2]?.trim() || undefined;
  const match = RELATION_RE.exec(body);
  if (!match) return null;
  const relation = match[2];
  const source = parseEndpoint(match[1], 'source');
  const target = parseEndpoint(match[3], 'target');
  if (!source.id || !target.id) return null;
  return {
    source: source.id,
    target: target.id,
    relation,
    label,
    line: relation.includes('..') ? 'dotted' : 'solid',
    startMarker: markerForStart(relation),
    endMarker: markerForEnd(relation),
    sourceMultiplicity: source.multiplicity,
    targetMultiplicity: target.multiplicity,
  };
}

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

function normalizeClassName(value: string): string {
  return value.trim().replace(/^\["?|"?\]$/g, '');
}

export function parseClassDiagram(lines: string[]): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, GraphNode>();
  const nodeOrder: string[] = [];
  const edges: GraphEdge[] = [];
  const classDefs: ClassDef[] = [];
  const candidates: { source: string; target: string; parts: RelationParts; line: number }[] = [];
  let direction: Direction = 'TD';
  let headerSeen = false;
  let bodyClass: string | null = null;

  const addDiag = (
    message: string,
    line: number,
    col: number,
    severity: Diagnostic['severity'] = 'error',
  ) => diagnostics.push({ message, line, col, severity });

  const ensureClass = (rawId: string, label?: string): GraphNode => {
    const id = normalizeClassName(rawId);
    let node = nodes.get(id);
    if (!node) {
      node = {
        id,
        label: label ?? id,
        shape: 'class',
        classes: [],
        style: {},
        members: [],
      };
      nodes.set(id, node);
      nodeOrder.push(id);
    } else if (label !== undefined) {
      node.label = label;
    }
    if (!node.members) node.members = [];
    return node;
  };

  const addMember = (id: string, member: string, lineNo: number) => {
    const node = ensureClass(id);
    const value = member.trim();
    if (!value) return;
    node.members!.push(value);
    if (!headerSeen) {
      addDiag('Missing "classDiagram" header', lineNo, 1, 'warning');
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const text = stripComment(lines[i]);
    if (!text) continue;

    if (bodyClass) {
      if (text === '}') {
        bodyClass = null;
        continue;
      }
      if (text.endsWith('}')) {
        const member = text.slice(0, -1).trim();
        if (member) addMember(bodyClass, member, lineNo);
        bodyClass = null;
        continue;
      }
      addMember(bodyClass, text, lineNo);
      continue;
    }

    const header = /^classDiagram\b/i.exec(text);
    if (header) {
      if (headerSeen) addDiag('Duplicate diagram header', lineNo, 1, 'warning');
      headerSeen = true;
      continue;
    }

    const directionMatch = /^direction\s+([A-Za-z]{2})$/i.exec(text);
    if (directionMatch) {
      const candidate = directionMatch[1].toUpperCase() as Direction;
      if (DIRECTIONS.includes(candidate)) direction = candidate;
      else addDiag(`Unknown direction "${directionMatch[1]}", using TD`, lineNo, 1, 'warning');
      continue;
    }

    const classDefMatch = /^classDef\s+([^\s]+)\s*(.*)$/i.exec(text);
    if (classDefMatch) {
      classDefs.push({ name: classDefMatch[1], styles: parseStyles(classDefMatch[2]) });
      continue;
    }

    const styleMatch = /^style\s+(\S+)\s+(.+)$/i.exec(text);
    if (styleMatch) {
      const node = ensureClass(styleMatch[1]);
      Object.assign(node.style, parseStyles(styleMatch[2]));
      continue;
    }

    const classStyleMatch = /^class\s+([^\s]+)\s+([^\s]+)$/i.exec(text);
    if (classStyleMatch && classStyleMatch[1].includes(',')) {
      const names = classStyleMatch[2].split(',').map((name) => name.trim()).filter(Boolean);
      for (const id of classStyleMatch[1].split(',').map((item) => item.trim()).filter(Boolean)) {
        const node = ensureClass(id);
        for (const name of names) {
          if (!node.classes.includes(name)) node.classes.push(name);
        }
      }
      continue;
    }

    const oneLineClass =
      /^class\s+([^\s\[\]"]+)(?:\s*\["(.*)"\])?\s*\{(.*)\}\s*$/i.exec(text);
    if (oneLineClass) {
      const node = ensureClass(oneLineClass[1], oneLineClass[2] ? decodeEntities(oneLineClass[2]) : undefined);
      for (const member of oneLineClass[3].split(';')) {
        if (member.trim()) node.members!.push(member.trim());
      }
      continue;
    }

    const blockStart = /^class\s+([^\s\[\]"]+)(?:\s*\["(.*)"\])?\s*\{\s*$/i.exec(text);
    if (blockStart) {
      ensureClass(blockStart[1], blockStart[2] ? decodeEntities(blockStart[2]) : undefined);
      bodyClass = normalizeClassName(blockStart[1]);
      continue;
    }

    const classDecl = /^class\s+([^\s\[\]"]+)(?:\s*\["(.*)"\])?\s*$/i.exec(text);
    if (classDecl) {
      ensureClass(classDecl[1], classDecl[2] ? decodeEntities(classDecl[2]) : undefined);
      continue;
    }

    if (/^(namespace|cssClass)\b/i.test(text)) {
      addDiag(`"${text.split(/\s+/)[0]}" is not supported in this editor.`, lineNo, 1, 'warning');
      continue;
    }

    const relation = parseRelation(text);
    if (relation) {
      ensureClass(relation.source);
      ensureClass(relation.target);
      candidates.push({ source: relation.source, target: relation.target, parts: relation, line: lineNo });
      continue;
    }

    const member = /^([A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*)\s*:\s*(.+)$/.exec(text);
    if (member) {
      addMember(member[1], member[2], lineNo);
      continue;
    }

    if (/^[A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*$/.test(text)) {
      ensureClass(text);
      continue;
    }

    addDiag(`Could not parse class diagram statement "${text}"`, lineNo, 1, 'warning');
  }

  if (bodyClass) addDiag('Class body is missing its closing "}"', lines.length, 1);

  for (const candidate of candidates) {
    const { parts } = candidate;
    edges.push({
      id: `e_${edges.length + 1}`,
      source: normalizeClassName(candidate.source),
      target: normalizeClassName(candidate.target),
      label: parts.label,
      line: parts.line,
      startArrow: Boolean(parts.startMarker),
      endArrow: Boolean(parts.endMarker),
      startMarker: parts.startMarker,
      endMarker: parts.endMarker,
      relation: parts.relation,
      sourceMultiplicity: parts.sourceMultiplicity,
      targetMultiplicity: parts.targetMultiplicity,
    });
  }

  if (!headerSeen) {
    addDiag('Missing diagram header — add "classDiagram" at the top', 1, 1, 'warning');
  }

  const graph: GraphModel = {
    kind: 'class',
    direction,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    subgraphs: [],
    classDefs,
  };

  return {
    graph,
    diagnostics,
    valid: !diagnostics.some((diagnostic) => diagnostic.severity === 'error'),
  };
}
