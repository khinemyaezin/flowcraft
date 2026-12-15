import type {
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeShape,
  SequenceMessage,
  SequenceModel,
  Subgraph,
} from './types';

const SHAPE_WRAPPERS: Partial<Record<NodeShape, [string, string]>> = {
  rect: ['[', ']'],
  round: ['(', ')'],
  stadium: ['([', '])'],
  subroutine: ['[[', ']]'],
  cylinder: ['[(', ')]'],
  circle: ['((', '))'],
  diamond: ['{', '}'],
  hexagon: ['{{', '}}'],
  parallelogram: ['[/', '/]'],
};

function escapeLabel(label: string): string {
  return label.replace(/"/g, '#quot;').replace(/\\n|\r?\n/g, '<br/>');
}

function escapeEdgeLabel(label: string): string {
  return label.replace(/\|/g, '#124;').replace(/\\n|\r?\n/g, '<br/>');
}

function quoteLabel(label: string): string {
  return `"${escapeLabel(label)}"`;
}

function edgeOperator(edge: GraphEdge): string {
  if (edge.line === 'dotted') {
    if (edge.startArrow && edge.endArrow) return '<-.->';
    if (edge.startArrow) return '<-.-';
    return edge.endArrow ? '-.->' : '-.-';
  }
  if (edge.line === 'thick') {
    if (edge.startArrow && edge.endArrow) return '<==>';
    if (edge.startArrow) return '<==';
    return edge.endArrow ? '==>' : '===';
  }
  if (edge.startArrow && edge.endArrow) return '<-->';
  if (edge.startArrow && !edge.endArrow) return '<--';
  return edge.endArrow ? '-->' : '---';
}

function classRelation(edge: GraphEdge): string {
  if (edge.relation) return edge.relation;
  const dotted = edge.line === 'dotted';
  const base = dotted ? '..' : '--';
  if (edge.startMarker === 'triangle') return dotted ? '<|..' : '<|--';
  if (edge.endMarker === 'triangle') return dotted ? '..|>' : '--|>';
  if (edge.startMarker === 'diamond') return dotted ? '*..' : '*--';
  if (edge.endMarker === 'diamond') return dotted ? '..*' : '--*';
  if (edge.startMarker === 'diamondOpen') return dotted ? 'o..' : 'o--';
  if (edge.endMarker === 'diamondOpen') return dotted ? '..o' : '--o';
  if (edge.startMarker === 'arrow') return dotted ? '<..' : '<--';
  if (edge.endMarker === 'arrow') return dotted ? '..>' : '-->';
  if (edge.startArrow) return dotted ? '<..' : '<--';
  if (edge.endArrow) return dotted ? '..>' : '-->';
  return base;
}

function nodeDeclaration(node: GraphNode): string {
  const [open, close] = SHAPE_WRAPPERS[node.shape] ?? SHAPE_WRAPPERS.rect!;
  return `${node.id}${open}${quoteLabel(node.label)}${close}`;
}

function styleLines(graph: GraphModel): string[] {
  const lines: string[] = [];
  for (const def of graph.classDefs) {
    const props = Object.entries(def.styles)
      .map(([key, value]) => `${key}:${value}`)
      .join(',');
    lines.push(`  classDef ${def.name} ${props}`.trimEnd());
  }

  const byClass = new Map<string, string[]>();
  for (const node of graph.nodes) {
    for (const className of node.classes) {
      const list = byClass.get(className) ?? [];
      list.push(node.id);
      byClass.set(className, list);
    }
  }
  for (const [className, ids] of byClass) {
    lines.push(`  class ${ids.join(',')} ${className}`);
  }

  for (const node of graph.nodes) {
    const entries = Object.entries(node.style);
    if (entries.length === 0) continue;
    lines.push(`  style ${node.id} ${entries.map(([key, value]) => `${key}:${value}`).join(',')}`);
  }
  return lines;
}

function serializeFlowchart(graph: GraphModel): string {
  const lines: string[] = [`flowchart ${graph.direction}`];
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const subgraphIds = new Set(graph.subgraphs.map((subgraph) => subgraph.id));
  const validParent = (node: GraphNode) =>
    node.parent && subgraphIds.has(node.parent) ? node.parent : undefined;

  for (const node of graph.nodes.filter((item) => !validParent(item))) {
    lines.push(`  ${nodeDeclaration(node)}`);
  }

  const subgraphsByParent = new Map<string | undefined, Subgraph[]>();
  for (const subgraph of graph.subgraphs) {
    const parent =
      subgraph.parent && subgraphIds.has(subgraph.parent) ? subgraph.parent : undefined;
    const list = subgraphsByParent.get(parent) ?? [];
    list.push(subgraph);
    subgraphsByParent.set(parent, list);
  }

  const emitSubgraph = (id: string, depth: number) => {
    const subgraph = graph.subgraphs.find((item) => item.id === id);
    if (!subgraph) return;
    const indent = '  '.repeat(depth);
    lines.push(`${indent}subgraph ${subgraph.id} [${quoteLabel(subgraph.title)}]`);
    for (const node of graph.nodes) {
      if (validParent(node) === id) {
        lines.push(`${indent}  ${nodeDeclaration(node)}`);
      }
    }
    for (const child of subgraphsByParent.get(id) ?? []) emitSubgraph(child.id, depth + 1);
    lines.push(`${indent}end`);
  };

  for (const subgraph of subgraphsByParent.get(undefined) ?? []) {
    emitSubgraph(subgraph.id, 1);
  }

  for (const edge of graph.edges) {
    if (!nodeById.has(edge.source) && !subgraphIds.has(edge.source)) continue;
    if (!nodeById.has(edge.target) && !subgraphIds.has(edge.target)) continue;
    const label = edge.label?.trim();
    const labelPart = label ? `|${escapeEdgeLabel(label)}|` : '';
    lines.push(`  ${edge.source} ${edgeOperator(edge)}${labelPart} ${edge.target}`);
  }

  lines.push(...styleLines(graph));
  return `${lines.join('\n')}\n`;
}

function serializeClassDiagram(graph: GraphModel): string {
  const lines: string[] = ['classDiagram'];
  if (graph.direction !== 'TD') lines.push(`  direction ${graph.direction}`);

  for (const node of graph.nodes) {
    const label = node.label && node.label !== node.id ? `[${quoteLabel(node.label)}]` : '';
    const members = node.members ?? [];
    if (members.length === 0) {
      lines.push(`  class ${node.id}${label}`);
    } else {
      lines.push(`  class ${node.id}${label} {`);
      for (const member of members) lines.push(`    ${member}`);
      lines.push('  }');
    }
  }

  for (const edge of graph.edges) {
    const label = edge.label?.trim();
    const source = edge.sourceMultiplicity
      ? `${edge.source} "${edge.sourceMultiplicity}"`
      : edge.source;
    const target = edge.targetMultiplicity
      ? `"${edge.targetMultiplicity}" ${edge.target}`
      : edge.target;
    lines.push(
      `  ${source} ${classRelation(edge)} ${target}${label ? ` : ${label}` : ''}`,
    );
  }

  lines.push(...styleLines(graph));
  return `${lines.join('\n')}\n`;
}

function stateNodeDeclaration(node: GraphNode): string {
  if (node.label && node.label !== node.id) return `state ${quoteLabel(node.label)} as ${node.id}`;
  return `state ${node.id}`;
}

function serializeStateDiagram(graph: GraphModel): string {
  const lines: string[] = ['stateDiagram-v2'];
  if (graph.direction !== 'TD') lines.push(`  direction ${graph.direction}`);
  const pseudo = new Set(['__start__', '__end__']);
  const subgraphIds = new Set(graph.subgraphs.map((subgraph) => subgraph.id));
  const validParent = (node: GraphNode) =>
    node.parent && subgraphIds.has(node.parent) ? node.parent : undefined;

  for (const node of graph.nodes) {
    if (pseudo.has(node.id) || node.shape === 'stateStart' || node.shape === 'stateEnd') continue;
    if (!validParent(node)) lines.push(`  ${stateNodeDeclaration(node)}`);
  }

  const childrenOf = new Map<string | undefined, Subgraph[]>();
  for (const subgraph of graph.subgraphs) {
    const parent =
      subgraph.parent && subgraphIds.has(subgraph.parent) ? subgraph.parent : undefined;
    const list = childrenOf.get(parent) ?? [];
    list.push(subgraph);
    childrenOf.set(parent, list);
  }

  const emitComposite = (id: string, depth: number) => {
    const subgraph = graph.subgraphs.find((item) => item.id === id);
    if (!subgraph) return;
    const indent = '  '.repeat(depth);
    const head =
      subgraph.title && subgraph.title !== subgraph.id
        ? `state ${quoteLabel(subgraph.title)} as ${subgraph.id} {`
        : `state ${subgraph.id} {`;
    lines.push(`${indent}${head}`);
    for (const node of graph.nodes) {
      if (pseudo.has(node.id) || node.shape === 'stateStart' || node.shape === 'stateEnd') continue;
      if (validParent(node) === id) lines.push(`${indent}  ${stateNodeDeclaration(node)}`);
    }
    for (const child of childrenOf.get(id) ?? []) emitComposite(child.id, depth + 1);
    lines.push(`${indent}}`);
  };

  for (const subgraph of childrenOf.get(undefined) ?? []) emitComposite(subgraph.id, 1);

  const endpoint = (id: string) => (id === '__start__' || id === '__end__' ? '[*]' : id);
  for (const edge of graph.edges) {
    const label = edge.label?.trim();
    lines.push(`  ${endpoint(edge.source)} --> ${endpoint(edge.target)}${label ? ` : ${label}` : ''}`);
  }

  lines.push(...styleLines(graph));
  return `${lines.join('\n')}\n`;
}

function messageOperator(message: SequenceMessage): string {
  if (message.line === 'dotted') {
    if (message.arrow === 'cross') return '--x';
    if (message.arrow === 'open') return '--)';
    if (message.arrow === 'none') return '-->';
    return '-->>';
  }
  if (message.arrow === 'cross') return '-x';
  if (message.arrow === 'open') return '-)';
  if (message.arrow === 'none') return '->';
  return '->>';
}

function serializeText(value: string): string {
  return value.replace(/\r?\n/g, ' ');
}

function serializeSequenceDiagram(graph: GraphModel): string {
  const lines: string[] = ['sequenceDiagram'];
  const sequence = graph.sequence;
  if (!sequence) return `${lines.join('\n')}\n`;

  for (const actor of sequence.actors) {
    const keyword = actor.kind === 'actor' ? 'actor' : 'participant';
    if (actor.label && actor.label !== actor.id) {
      lines.push(`  ${keyword} ${actor.id} as ${serializeText(actor.label)}`);
    } else {
      lines.push(`  ${keyword} ${actor.id}`);
    }
  }

  for (const event of sequence.events) {
    if (event.kind === 'message') {
      lines.push(
        `  ${event.message.from}${messageOperator(event.message)}${event.message.to}: ${serializeText(event.message.text)}`.trimEnd(),
      );
    } else {
      const note = event.note;
      const placement =
        note.placement === 'left'
          ? 'left of'
          : note.placement === 'right'
            ? 'right of'
            : 'over';
      lines.push(
        `  Note ${placement} ${note.over.join(', ')}: ${serializeText(note.text)}`.trimEnd(),
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

export function serializeDiagram(graph: GraphModel): string {
  switch (graph.kind) {
    case 'class':
      return serializeClassDiagram(graph);
    case 'state':
      return serializeStateDiagram(graph);
    case 'sequence':
      return serializeSequenceDiagram(graph);
    case 'flowchart':
    default:
      return serializeFlowchart(graph);
  }
}

/** Unique, Mermaid-safe id generator used by canvas actions. */
export function nextNodeId(graph: GraphModel): string {
  let index = graph.nodes.length + 1;
  let candidate = `N${index}`;
  const used = new Set([
    ...graph.nodes.map((node) => node.id),
    ...graph.subgraphs.map((subgraph) => subgraph.id),
  ]);
  while (used.has(candidate)) {
    index += 1;
    candidate = `N${index}`;
  }
  return candidate;
}

export function nextEdgeId(graph: GraphModel): string {
  let index = graph.edges.length + 1;
  let candidate = `e_${index}`;
  const used = new Set(graph.edges.map((edge) => edge.id));
  while (used.has(candidate)) {
    index += 1;
    candidate = `e_${index}`;
  }
  return candidate;
}

/** Unique sequence event id, reusing the m_/n_ prefixes from the parser. */
export function nextSequenceEventId(
  sequence: SequenceModel | undefined,
  prefix: 'm' | 'n',
): string {
  const used = new Set(
    (sequence?.events ?? []).map((event) =>
      event.kind === 'message' ? event.message.id : event.note.id,
    ),
  );
  let index = used.size + 1;
  let candidate = `${prefix}_${index}`;
  while (used.has(candidate)) {
    index += 1;
    candidate = `${prefix}_${index}`;
  }
  return candidate;
}
