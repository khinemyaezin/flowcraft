import type { Edge, EdgeMarkerType, Node } from '@xyflow/react';
import { MarkerType } from '@xyflow/react';
import type { EdgeMarker, EdgeHandlePin, GraphModel } from '@/core/types';
import type { LayoutResult } from '@/layout/layout';
import { chooseSides, pinnedSides } from '@/layout/edge-routing';
import type { DiagramTheme } from '@/theme';
import { resolveEdgeStyle, resolveNodeStyle } from '@/render/styles';
import type { FlowEdgeType, FlowEdgeData } from './CanvasEdge';
import type { FlowNodeData, FlowNodeType, SubgraphNodeType } from './CanvasNode';

export interface CanvasElements {
  nodes: (FlowNodeType | SubgraphNodeType)[];
  edges: FlowEdgeType[];
}

export function canvasNodeId(graph: GraphModel, id: string): string {
  if (graph.nodes.some((node) => node.id === id)) return id;
  if (graph.subgraphs.some((subgraph) => subgraph.id === id)) return `sg:${id}`;
  return id;
}

function markerFor(
  marker: EdgeMarker | undefined,
  enabled: boolean,
  theme: DiagramTheme,
): EdgeMarkerType | undefined {
  if (marker === 'triangle') return 'flowcraft-uml-triangle';
  if (marker === 'diamond') return 'flowcraft-uml-diamond';
  if (marker === 'diamondOpen') return 'flowcraft-uml-diamond-open';
  if (!enabled && marker !== 'arrow') return undefined;
  return {
    type: MarkerType.ArrowClosed,
    color: theme.edge,
    width: 16,
    height: 16,
  };
}

export function buildCanvasElements(
  graph: GraphModel,
  layout: LayoutResult,
  theme: DiagramTheme,
  edgeHandles: Record<string, EdgeHandlePin> = {},
): CanvasElements {
  const nodes: (FlowNodeType | SubgraphNodeType)[] = [];
  const edges: FlowEdgeType[] = [];

  for (const subgraph of layout.subgraphs) {
    const subgraphNode: SubgraphNodeType = {
      id: `sg:${subgraph.id}`,
      type: 'subgraphNode',
      position: { x: subgraph.x, y: subgraph.y },
      data: {
        width: subgraph.width,
        height: subgraph.height,
        title: subgraph.title,
      },
      style: {
        width: subgraph.width,
        height: subgraph.height,
        zIndex: 0,
      },
      draggable: true,
      selectable: true,
      connectable: true,
      deletable: false,
      focusable: false,
      zIndex: 0,
    };
    nodes.push(subgraphNode);
  }

  for (const layoutNode of layout.nodes) {
    const source = graph.nodes.find((node) => node.id === layoutNode.id);
    if (!source) continue;
    const style = resolveNodeStyle(source, graph.classDefs, theme);
    const data: FlowNodeData = {
      width: layoutNode.width,
      height: layoutNode.height,
      label: layoutNode.label,
      shape: layoutNode.shape,
      lines: layoutNode.lines,
      members: layoutNode.members,
      style,
      selectedColor: theme.selection,
    };
    const node: FlowNodeType = {
      id: layoutNode.id,
      type: 'flowNode',
      position: { x: layoutNode.x, y: layoutNode.y },
      data,
      style: {
        width: layoutNode.width,
        height: layoutNode.height,
      },
      width: layoutNode.width,
      height: layoutNode.height,
      zIndex: 2,
      selectable: true,
      draggable: true,
      connectable: true,
    };
    nodes.push(node);
  }

  for (const edge of graph.edges) {
    if (!layout.rects.has(edge.source) || !layout.rects.has(edge.target)) continue;
    const sourceRect = layout.rects.get(edge.source)!;
    const targetRect = layout.rects.get(edge.target)!;
    const sides =
      edge.source === edge.target
        ? { source: 'right' as const, target: 'right' as const }
        : (pinnedSides(edge, edgeHandles) ?? chooseSides(sourceRect, targetRect));
    const style = resolveEdgeStyle(edge, theme);
    const data: FlowEdgeData = {
      label: edge.label,
      line: edge.line,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      dash: style.strokeDasharray,
      labelBg: theme.edgeLabelBg,
      labelText: theme.edgeLabelText,
      selectedStroke: theme.selection,
      sourceSide: sides.source,
      targetSide: sides.target,
    };
    const rfEdge: Edge<FlowEdgeData> = {
      id: edge.id,
      source: canvasNodeId(graph, edge.source),
      target: canvasNodeId(graph, edge.target),
      sourceHandle: sides.source,
      targetHandle: sides.target,
      type: 'flowEdge',
      data,
      markerEnd: markerFor(edge.endMarker, edge.endArrow, theme),
      markerStart: markerFor(edge.startMarker, edge.startArrow, theme),
      selectable: true,
      deletable: true,
      focusable: false,
      zIndex: 1,
      ariaLabel: edge.label
        ? `${edge.source} to ${edge.target}: ${edge.label}`
        : `${edge.source} to ${edge.target}`,
    };
    edges.push(rfEdge as FlowEdgeType);
  }

  return { nodes, edges };
}
