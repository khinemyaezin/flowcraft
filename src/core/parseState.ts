import type {
  ClassDef,
  Diagnostic,
  Direction,
  GraphEdge,
  GraphModel,
  GraphNode,
  ParseResult,
  Subgraph,
} from './types';
import { decodeEntities, stripComment, unquote } from './syntax';

const DIRECTIONS: Direction[] = ['TB', 'TD', 'BT', 'LR', 'RL'];
const START_ID = '__start__';
const END_ID = '__end__';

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

export function parseStateDiagram(lines: string[]): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, GraphNode>();
  const nodeOrder: string[] = [];
  const edges: GraphEdge[] = [];
  const subgraphs: Subgraph[] = [];
  const subgraphOrder: string[] = [];
  const classDefs: ClassDef[] = [];
  const stack: string[] = [];
  let direction: Direction = 'TD';
  let headerSeen = false;

  const addDiag = (
    message: string,
    line: number,
    col: number,
    severity: Diagnostic['severity'] = 'error',
  ) => diagnostics.push({ message, line, col, severity });

  const addNode = (
    id: string,
    options: Partial<Pick<GraphNode, 'label' | 'shape' | 'parent'>> = {},
  ): GraphNode => {
    let node = nodes.get(id);
    if (!node) {
      node = {
        id,
        label: options.label ?? id,
        shape: options.shape ?? 'round',
        classes: [],
        style: {},
        parent: options.parent ?? stack.at(-1),
      };
      nodes.set(id, node);
      nodeOrder.push(id);
    } else {
      if (options.label !== undefined) node.label = options.label;
      if (options.shape !== undefined) node.shape = options.shape;
      if (!node.parent && options.parent) node.parent = options.parent;
    }
    return node;
  };

  const subgraphIds = () => new Set(subgraphs.map((subgraph) => subgraph.id));

  const ensureState = (rawId: string): string => {
    const id = unquote(rawId);
    if (id === '[*]') return START_ID;
    if (id === START_ID || id === END_ID) return id;
    if (!subgraphIds().has(id)) addNode(id);
    return id;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const text = stripComment(lines[i]);
    if (!text) continue;

    const header = /^stateDiagram(?:-v2)?\b/i.exec(text);
    if (header) {
      if (headerSeen) addDiag('Duplicate diagram header', lineNo, 1, 'warning');
      headerSeen = true;
      continue;
    }

    if (text === '}') {
      if (stack.length === 0) addDiag('Closing "}" found without an open composite state', lineNo, 1);
      else stack.pop();
      continue;
    }

    if (/^end$/i.test(text)) {
      addDiag('"end" is not used in state diagrams — use "}"', lineNo, 1, 'warning');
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
      const node = addNode(styleMatch[1]);
      Object.assign(node.style, parseStyles(styleMatch[2]));
      continue;
    }

    const stateDecl =
      /^state\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*)(\s*\{)?\s*$/i.exec(
        text,
      );
    if (stateDecl) {
      const title = stateDecl[1] ? decodeEntities(stateDecl[1]) : stateDecl[2];
      const id = stateDecl[2];
      if (stateDecl[3]) {
        if (subgraphIds().has(id)) {
          addDiag(`Duplicate composite state "${id}"`, lineNo, 1, 'warning');
        } else {
          subgraphs.push({ id, title, parent: stack.at(-1) });
          subgraphOrder.push(id);
          stack.push(id);
        }
      } else {
        addNode(id, { label: title, shape: 'round' });
      }
      continue;
    }

    if (/^note\b/i.test(text)) {
      addDiag('State notes are not supported yet.', lineNo, 1, 'warning');
      continue;
    }

    if (/^(class|click)\b/i.test(text)) {
      addDiag(`"${text.split(/\s+/)[0]}" is not supported in state diagrams.`, lineNo, 1, 'warning');
      continue;
    }

    const transition = /^(.+?)\s*-->\s*(.+?)(?:\s*:\s*(.*))?$/.exec(text);
    if (transition) {
      const left = transition[1].trim();
      const right = transition[2].trim();
      let source = left === '[*]' ? START_ID : ensureState(left);
      let target = right === '[*]' ? END_ID : ensureState(right);

      if (source === START_ID) addNode(START_ID, { label: '', shape: 'stateStart' });
      if (target === START_ID) target = START_ID;
      if (source === END_ID) source = END_ID;
      if (target === END_ID) addNode(END_ID, { label: '', shape: 'stateEnd' });

      const existing = subgraphIds();
      if (existing.has(source) && !nodes.has(source)) {
        // Composite state endpoint: keep the subgraph id as the edge endpoint.
      }
      if (existing.has(target) && !nodes.has(target)) {
        // Composite state endpoint: keep the subgraph id as the edge endpoint.
      }

      edges.push({
        id: `e_${edges.length + 1}`,
        source,
        target,
        label: transition[3]?.trim() || undefined,
        line: 'solid',
        startArrow: false,
        endArrow: true,
        endMarker: 'arrow',
      });
      continue;
    }

    if (/^[A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*$/.test(text)) {
      addNode(text);
      continue;
    }

    addDiag(`Could not parse state diagram statement "${text}"`, lineNo, 1, 'warning');
  }

  if (stack.length > 0) {
    addDiag('Composite state is missing its closing "}"', lines.length, 1);
  }
  if (!headerSeen) {
    addDiag('Missing diagram header — add "stateDiagram-v2" at the top', 1, 1, 'warning');
  }

  const graph: GraphModel = {
    kind: 'state',
    direction,
    nodes: nodeOrder.map((id) => nodes.get(id)!).filter(Boolean),
    edges,
    subgraphs: subgraphOrder
      .map((id) => subgraphs.find((subgraph) => subgraph.id === id)!)
      .filter(Boolean),
    classDefs,
  };

  return {
    graph,
    diagnostics,
    valid: !diagnostics.some((diagnostic) => diagnostic.severity === 'error'),
  };
}
