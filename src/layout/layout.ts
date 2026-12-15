import dagre from '@dagrejs/dagre';
import type { GraphModel, Point } from '@/core/types';
import { measureNode, measureText } from './measure';
import { layoutSequence, type SequenceLayout } from './sequenceLayout';

export interface LayoutNode {
  id: string;
  label: string;
  shape: string;
  classes: string[];
  style: Record<string, string>;
  parent?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
  members?: string[];
}

export interface LayoutSubgraph {
  id: string;
  title: string;
  parent?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  nodeMap: Map<string, LayoutNode>;
  subgraphs: LayoutSubgraph[];
  bounds: LayoutBounds;
  /** Bounding boxes for nodes and subgraphs, keyed by diagram id. */
  rects: Map<string, LayoutBounds>;
  sequence?: SequenceLayout;
}

function rankdir(direction: GraphModel['direction']): string {
  switch (direction) {
    case 'TD':
    case 'TB':
      return 'TB';
    case 'BT':
      return 'BT';
    case 'LR':
      return 'LR';
    case 'RL':
      return 'RL';
    default:
      return 'TB';
  }
}

const SUBGRAPH_PAD_X = 24;
const SUBGRAPH_PAD_BOTTOM = 22;
const SUBGRAPH_TITLE_SPACE = 42;

export function layoutDiagram(
  graph: GraphModel,
  options: { pins?: Record<string, Point>; autoLayout?: boolean } = {},
): LayoutResult {
  if (graph.kind === 'sequence') {
    const sequence = layoutSequence(graph);
    return {
      nodes: [],
      nodeMap: new Map(),
      subgraphs: [],
      bounds: sequence.bounds,
      rects: new Map(),
      sequence,
    };
  }

  const autoLayout = options.autoLayout ?? true;
  const pins = options.pins ?? {};
  const metrics = new Map(
    graph.nodes.map((node) => [
      node.id,
      measureNode({ label: node.label, shape: node.shape, members: node.members }),
    ]),
  );

  const g = new dagre.graphlib.Graph({ compound: true, multigraph: false });
  g.setGraph({
    rankdir: rankdir(graph.direction),
    nodesep: 52,
    ranksep: 82,
    marginx: 48,
    marginy: 48,
    ranker: 'network-simplex',
  });
  g.setDefaultEdgeLabel(() => ({}));

  const subgraphIds = new Set(graph.subgraphs.map((s) => s.id));

  for (const subgraph of graph.subgraphs) {
    g.setNode(subgraph.id, { width: 180, height: 70 });
    if (subgraph.parent && subgraphIds.has(subgraph.parent)) {
      g.setParent(subgraph.id, subgraph.parent);
    }
  }

  for (const node of graph.nodes) {
    const metric = metrics.get(node.id)!;
    g.setNode(node.id, { width: metric.width, height: metric.height });
    if (node.parent && subgraphIds.has(node.parent)) {
      g.setParent(node.id, node.parent);
    }
  }

  const seenPairs = new Set<string>();
  // Dagre's compound layout cannot rank edges that touch a cluster directly.
  // Give each connected subgraph a tiny anchor node inside the cluster so the
  // surrounding nodes still rank before/after the group as a whole.
  const anchors = new Map<string, string>();
  const anchorFor = (id: string): string => {
    if (!subgraphIds.has(id)) return id;
    let anchor = anchors.get(id);
    if (!anchor) {
      anchor = `__sg_anchor__${id}`;
      anchors.set(id, anchor);
      g.setNode(anchor, { width: 1, height: 1 });
      g.setParent(anchor, id);
    }
    return anchor;
  };
  for (const edge of graph.edges) {
    if (!g.hasNode(edge.source) || !g.hasNode(edge.target)) continue;
    const source = anchorFor(edge.source);
    const target = anchorFor(edge.target);
    if (source === target) continue;
    const key = `${source}\u0000${target}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    g.setEdge(source, target);
  }

  try {
    dagre.layout(g);
  } catch {
    // Fall back to a simple grid if dagre cannot lay out a malformed graph.
    graph.nodes.forEach((node, index) => {
      const metric = metrics.get(node.id)!;
      g.setNode(node.id, {
        x: 80 + (index % 4) * 240,
        y: 80 + Math.floor(index / 4) * 140,
        width: metric.width,
        height: metric.height,
      });
    });
  }

  const nodes: LayoutNode[] = graph.nodes.map((node) => {
    const metric = metrics.get(node.id)!;
    const laidOut = g.node(node.id);
    let x = laidOut ? laidOut.x - metric.width / 2 : 0;
    let y = laidOut ? laidOut.y - metric.height / 2 : 0;
    const pin = autoLayout ? undefined : pins[node.id];
    if (pin) {
      x = pin.x;
      y = pin.y;
    }
    return {
      id: node.id,
      label: node.label,
      shape: node.shape,
      classes: node.classes,
      style: node.style,
      parent: node.parent,
      x,
      y,
      width: metric.width,
      height: metric.height,
      lines: metric.lines,
      members: node.members,
    };
  });
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));

  // Compute subgraph boxes from the final node positions. Processing children
  // first lets nested boxes expand their parents.
  const defaultSizes = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const subgraph of graph.subgraphs) {
    const laidOut = g.node(subgraph.id);
    defaultSizes.set(subgraph.id, {
      x: laidOut ? laidOut.x - 90 : -50 + graph.subgraphs.indexOf(subgraph) * 20,
      y: laidOut ? laidOut.y - 35 : -50 + graph.subgraphs.indexOf(subgraph) * 20,
      width: 180,
      height: 70,
    });
  }

  const boxes = new Map<string, LayoutSubgraph>();
  const childrenOf = new Map<string | undefined, typeof graph.subgraphs>();
  for (const subgraph of graph.subgraphs) {
    const parent =
      subgraph.parent && subgraphIds.has(subgraph.parent) ? subgraph.parent : undefined;
    const list = childrenOf.get(parent) ?? [];
    list.push(subgraph);
    childrenOf.set(parent, list);
  }

  const computeBox = (id: string): LayoutSubgraph | undefined => {
    const subgraph = graph.subgraphs.find((s) => s.id === id);
    if (!subgraph) return undefined;
    const members = nodes.filter((node) => node.parent === id);
    const childBoxes = (childrenOf.get(id) ?? [])
      .map((child) => computeBox(child.id))
      .filter((box): box is LayoutSubgraph => Boolean(box));

    const titleWidth = measureText(subgraph.title) + 40;
    if (members.length === 0 && childBoxes.length === 0) {
      const fallback = defaultSizes.get(id)!;
      const width = Math.max(fallback.width, titleWidth);
      const box = { id, title: subgraph.title, parent: subgraph.parent, ...fallback, width };
      boxes.set(id, box);
      return box;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const member of members) {
      minX = Math.min(minX, member.x);
      minY = Math.min(minY, member.y);
      maxX = Math.max(maxX, member.x + member.width);
      maxY = Math.max(maxY, member.y + member.height);
    }
    for (const child of childBoxes) {
      minX = Math.min(minX, child.x);
      minY = Math.min(minY, child.y);
      maxX = Math.max(maxX, child.x + child.width);
      maxY = Math.max(maxY, child.y + child.height);
    }

    minX -= SUBGRAPH_PAD_X;
    minY -= SUBGRAPH_TITLE_SPACE;
    maxX += SUBGRAPH_PAD_X;
    maxY += SUBGRAPH_PAD_BOTTOM;

    if (maxX - minX < titleWidth) {
      maxX = minX + titleWidth;
    }

    const box: LayoutSubgraph = {
      id,
      title: subgraph.title,
      parent: subgraph.parent,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
    boxes.set(id, box);
    return box;
  };

  for (const subgraph of graph.subgraphs) {
    computeBox(subgraph.id);
  }

  const subgraphs = graph.subgraphs
    .map((s) => boxes.get(s.id))
    .filter((box): box is LayoutSubgraph => Boolean(box));

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.width);
    maxY = Math.max(maxY, node.y + node.height);
  }
  for (const box of subgraphs) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 800;
    maxY = 600;
  }

  const rects = new Map<string, LayoutBounds>();
  for (const node of nodes) {
    rects.set(node.id, { x: node.x, y: node.y, width: node.width, height: node.height });
  }
  for (const box of subgraphs) {
    rects.set(box.id, { x: box.x, y: box.y, width: box.width, height: box.height });
  }

  return {
    nodes,
    nodeMap,
    subgraphs,
    bounds: {
      x: minX - 32,
      y: minY - 32,
      width: maxX - minX + 64,
      height: maxY - minY + 64,
    },
    rects,
  };
}
