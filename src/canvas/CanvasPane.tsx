import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  Maximize2,
  Map as MapIcon,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';
import { diagramThemes } from '@/theme';
import { buildCanvasElements } from './buildCanvasElements';
import { CanvasEdge, type FlowEdgeType } from './CanvasEdge';
import {
  CanvasNode,
  CanvasSubgraph,
  type FlowNodeType,
  type SubgraphNodeType,
} from './CanvasNode';
import { CanvasActionsContext, type CanvasActions } from './canvasContext';
import { deepestSubgraphAt } from './groupMembership';
import { InlineLabelEditor } from './InlineLabelEditor';
import { MarkerDefs } from './MarkerDefs';
import { SequenceCanvas } from './SequenceCanvas';
import { layoutDiagram, type LayoutBounds } from '@/layout/layout';
import { chooseSides, isSide, pinnedSides } from '@/layout/edge-routing';
import { measureNode } from '@/layout/measure';
import { nextEdgeId, nextNodeId, serializeDiagram } from '@/core/serializer';
import type { ConnectorSide, EdgeHandlePin, NodeShape, Point } from '@/core/types';

type CanvasNodeType = FlowNodeType | SubgraphNodeType;

const nodeTypes = {
  flowNode: CanvasNode,
  subgraphNode: CanvasSubgraph,
};

const edgeTypes = {
  flowEdge: CanvasEdge,
};

interface EditingLabel {
  kind: 'node' | 'edge' | 'subgraph';
  id: string;
  value: string;
  x: number;
  y: number;
}

const EMPTY_POSITIONS: Record<string, Point> = {};
const EMPTY_EDGE_HANDLES: Record<string, EdgeHandlePin> = {};

function findFreeSpot(
  start: Point,
  size: { width: number; height: number },
  rects: Map<string, LayoutBounds>,
): Point {
  const gap = 28;
  const overlaps = (point: Point) =>
    [...rects.values()].some(
      (rect) =>
        point.x < rect.x + rect.width + gap &&
        point.x + size.width + gap > rect.x &&
        point.y < rect.y + rect.height + gap &&
        point.y + size.height + gap > rect.y,
    );
  if (!overlaps(start)) return start;
  for (let step = 1; step <= 8; step += 1) {
    const right = { x: start.x + step * (size.width + 56), y: start.y };
    if (!overlaps(right)) return right;
  }
  for (let step = 1; step <= 8; step += 1) {
    const down = { x: start.x, y: start.y + step * (size.height + 56) };
    if (!overlaps(down)) return down;
  }
  return { x: start.x + 9 * (size.width + 56), y: start.y };
}

function CanvasBoard() {
  const { graph, layout, valid } = useDiagram();
  const themeName = useUiStore((state) => state.theme);
  const minimapOpen = useUiStore((state) => state.minimapOpen);
  const toggleMinimap = useUiStore((state) => state.toggleMinimap);
  const setSelection = useUiStore((state) => state.setSelection);
  const setInspectorOpen = useUiStore((state) => state.setInspectorOpen);
  const notify = useUiStore((state) => state.notify);
  const theme = diagramThemes[themeName];

  const positions = useDocumentStore((state) => state.doc?.positions ?? EMPTY_POSITIONS);
  const edgeHandles = useDocumentStore(
    (state) => state.doc?.edgeHandles ?? EMPTY_EDGE_HANDLES,
  );
  const autoLayout = useDocumentStore((state) => state.doc?.autoLayout ?? true);
  const commit = useDocumentStore((state) => state.commit);
  const setPositions = useDocumentStore((state) => state.setPositions);
  const setViewport = useDocumentStore((state) => state.setViewport);
  const resetLayout = useDocumentStore((state) => state.resetLayout);

  const { screenToFlowPosition, fitView, setCenter, getViewport } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);
  const initialViewportRef = useRef(useDocumentStore.getState().doc?.viewport);
  const [editing, setEditing] = useState<EditingLabel | null>(null);

  const elements = useMemo(
    () => buildCanvasElements(graph, layout, theme, edgeHandles),
    [graph, layout, theme, edgeHandles],
  );

  const [flowNodes, setFlowNodes] = useState<CanvasNodeType[]>(elements.nodes);
  const [flowEdges, setFlowEdges] = useState<FlowEdgeType[]>(elements.edges);

  useEffect(() => {
    setFlowNodes((current) => {
      const selected = new Set(current.filter((node) => node.selected).map((node) => node.id));
      return elements.nodes.map((node) => ({
        ...node,
        selected: selected.has(node.id) ? true : undefined,
      }));
    });
    setFlowEdges((current) => {
      const selected = new Set(current.filter((edge) => edge.selected).map((edge) => edge.id));
      return elements.edges.map((edge) => ({
        ...edge,
        selected: selected.has(edge.id) ? true : undefined,
      }));
    });
  }, [elements]);

  const applyGraph = useCallback(
    (
      nextGraph: typeof graph,
      patch: {
        text?: string;
        positions?: Record<string, Point>;
        autoLayout?: boolean;
        edgeHandles?: Record<string, EdgeHandlePin>;
      } = {},
    ) => {
      commit(
        {
          text: patch.text ?? serializeDiagram(nextGraph),
          ...(patch.positions ? { positions: patch.positions } : {}),
          ...(patch.autoLayout !== undefined ? { autoLayout: patch.autoLayout } : {}),
          ...(patch.edgeHandles ? { edgeHandles: patch.edgeHandles } : {}),
        },
        'force',
      );
    },
    [commit],
  );

  const openNodeLabel = useCallback(
    (event: React.MouseEvent, node: Node) => {
      if (!valid) return;
      if (node.type === 'subgraphNode') {
        const id = node.id.replace(/^sg:/, '');
        const subgraph = graph.subgraphs.find((item) => item.id === id);
        if (!subgraph) return;
        setEditing({
          kind: 'subgraph',
          id,
          value: subgraph.title,
          x: event.clientX,
          y: event.clientY,
        });
        return;
      }
      if (node.type !== 'flowNode') return;
      const graphNode = graph.nodes.find((item) => item.id === node.id);
      if (!graphNode) return;
      setEditing({
        kind: 'node',
        id: node.id,
        value: graphNode.label,
        x: event.clientX,
        y: event.clientY,
      });
    },
    [graph.nodes, graph.subgraphs, valid],
  );

  const openEdgeLabel = useCallback(
    (id: string, position: { x: number; y: number }) => {
      if (!valid) return;
      const edge = graph.edges.find((item) => item.id === id);
      if (!edge) return;
      setEditing({
        kind: 'edge',
        id,
        value: edge.label ?? '',
        x: position.x,
        y: position.y,
      });
    },
    [graph.edges, valid],
  );

  const canvasActions = useMemo<CanvasActions>(
    () => ({ editEdgeLabel: openEdgeLabel }),
    [openEdgeLabel],
  );

  const saveLabel = useCallback(
    (value: string) => {
      if (!editing) return;
      if (editing.kind === 'node') {
        const nextGraph = {
          ...graph,
          nodes: graph.nodes.map((node) =>
            node.id === editing.id ? { ...node, label: value } : node,
          ),
        };
        applyGraph(nextGraph);
      } else if (editing.kind === 'subgraph') {
        const nextGraph = {
          ...graph,
          subgraphs: graph.subgraphs.map((subgraph) =>
            subgraph.id === editing.id
              ? { ...subgraph, title: value.trim() || subgraph.id }
              : subgraph,
          ),
        };
        applyGraph(nextGraph);
      } else {
        const nextGraph = {
          ...graph,
          edges: graph.edges.map((edge) =>
            edge.id === editing.id ? { ...edge, label: value.trim() || undefined } : edge,
          ),
        };
        applyGraph(nextGraph);
      }
      setEditing(null);
    },
    [applyGraph, editing, graph],
  );

  const addNode = useCallback(() => {
    if (!valid) return;
    // Inline label editing takes over the pane; an inspector left open from a
    // previous selection would cover the fresh node and its editor.
    setSelection(null);
    setInspectorOpen(false);
    const bounds = containerRef.current?.getBoundingClientRect();
    const center = bounds
      ? screenToFlowPosition({
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
        })
      : { x: 0, y: 0 };
    const id = nextNodeId(graph);
    const label =
      graph.kind === 'class'
        ? `NewClass${graph.nodes.length + 1}`
        : graph.kind === 'state'
          ? `NewState${graph.nodes.length + 1}`
          : `New node ${graph.nodes.length + 1}`;
    const shape: NodeShape =
      graph.kind === 'class' ? 'class' : graph.kind === 'state' ? 'round' : 'rect';
    const members = graph.kind === 'class' ? ['+attribute', '+method()'] : undefined;
    const metrics = measureNode({ label, shape, members });
    const position = {
      x: center.x - metrics.width / 2,
      y: center.y - metrics.height / 2,
    };
    const nextGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        { id, label, shape, classes: [], style: {}, ...(members ? { members } : {}) },
      ],
    };

    let target: Point;
    if (autoLayout) {
      // Stay in auto layout: dagre finds a spot for the new node instead of
      // dropping it on top of the existing diagram.
      const nextLayout = layoutDiagram(nextGraph, { autoLayout: true });
      const placed = nextLayout.nodeMap.get(id);
      target = placed
        ? { x: placed.x + placed.width / 2, y: placed.y + placed.height / 2 }
        : center;
      applyGraph(nextGraph);
    } else {
      const start = { x: center.x - metrics.width / 2, y: center.y - metrics.height / 2 };
      const position = findFreeSpot(start, metrics, layout.rects);
      target = { x: position.x + metrics.width / 2, y: position.y + metrics.height / 2 };
      applyGraph(nextGraph, {
        positions: { ...positions, [id]: position },
        autoLayout: false,
      });
    }

    // Bring the fresh node into view, then anchor the label editor in the
    // middle of the pane where the node now sits.
    window.setTimeout(() => {
      setCenter(target.x, target.y, {
        zoom: Math.min(getViewport().zoom, 1.15),
        duration: 320,
      });
    }, 180);
    if (bounds) {
      setEditing({
        kind: 'node',
        id,
        value: label,
        x: bounds.left + bounds.width / 2,
        // Sit just below the freshly placed node instead of covering it.
        y: bounds.top + bounds.height / 2 + metrics.height / 2 + 32,
      });
    }
  }, [
    applyGraph,
    autoLayout,
    graph,
    layout.rects,
    positions,
    screenToFlowPosition,
    setCenter,
    getViewport,
    setInspectorOpen,
    setSelection,
    valid,
  ]);

  const handleAutoLayout = useCallback(() => {
    resetLayout();
    notify('Auto layout applied', 'success');
    window.setTimeout(() => fitView({ padding: '8%', duration: 450, maxZoom: 1.15 }), 160);
  }, [fitView, notify, resetLayout]);

  const handleDelete = useCallback(
    ({ nodes: deletedNodes, edges: deletedEdges }: { nodes: Node[]; edges: Edge[] }) => {
      const nodeIds = new Set(
        deletedNodes.filter((node) => node.type === 'flowNode').map((node) => node.id),
      );
      const edgeIds = new Set(deletedEdges.map((edge) => edge.id));
      if (nodeIds.size === 0 && edgeIds.size === 0) return;

      const nextNodes = graph.nodes.filter((node) => !nodeIds.has(node.id));
      const nextEdges = graph.edges.filter(
        (edge) =>
          !edgeIds.has(edge.id) &&
          !nodeIds.has(edge.source) &&
          !nodeIds.has(edge.target),
      );
      const nextPositions = Object.fromEntries(
        Object.entries(positions).filter(([id]) => !nodeIds.has(id)),
      );
      const nextGraph = { ...graph, nodes: nextNodes, edges: nextEdges };
      const nextHandles = Object.fromEntries(
        Object.entries(edgeHandles).filter(
          ([id, pin]) =>
            !edgeIds.has(id) && !nodeIds.has(pin.source) && !nodeIds.has(pin.target),
        ),
      );
      commit(
        {
          text: serializeDiagram(nextGraph),
          positions: nextPositions,
          edgeHandles: nextHandles,
        },
        'force',
      );
      setSelection(null);
      setEditing(null);
    },
    [commit, edgeHandles, graph, positions, setSelection],
  );

  const resolveConnectionSides = useCallback(
    (
      sourceId: string,
      targetId: string,
      sourceHandle: string | null | undefined,
      targetHandle: string | null | undefined,
      keep?: {
        sourceId: string;
        targetId: string;
        sourceSide?: ConnectorSide;
        targetSide?: ConnectorSide;
      },
    ): { sourceSide: ConnectorSide; targetSide: ConnectorSide } => {
      if (sourceId === targetId) return { sourceSide: 'right', targetSide: 'right' };
      const sourceRect = layout.rects.get(sourceId);
      const targetRect = layout.rects.get(targetId);
      const auto =
        sourceRect && targetRect
          ? chooseSides(sourceRect, targetRect)
          : { source: 'right' as ConnectorSide, target: 'left' as ConnectorSide };
      return {
        sourceSide: isSide(sourceHandle)
          ? sourceHandle
          : keep?.sourceId === sourceId && keep.sourceSide
            ? keep.sourceSide
            : auto.source,
        targetSide: isSide(targetHandle)
          ? targetHandle
          : keep?.targetId === targetId && keep.targetSide
            ? keep.targetSide
            : auto.target,
      };
    },
    [layout.rects],
  );

  /** Freeze the currently rendered connector sides for every edge without a pin. */
  const freezeEdgeHandles = useCallback(
    (current: Record<string, EdgeHandlePin>): Record<string, EdgeHandlePin> => {
      const next = { ...current };
      for (const edge of graph.edges) {
        if (pinnedSides(edge, next)) continue;
        const sourceRect = layout.rects.get(edge.source);
        const targetRect = layout.rects.get(edge.target);
        if (!sourceRect || !targetRect) continue;
        const sides =
          edge.source === edge.target
            ? { source: 'right' as const, target: 'right' as const }
            : chooseSides(sourceRect, targetRect);
        next[edge.id] = {
          source: edge.source,
          target: edge.target,
          sourceSide: sides.source,
          targetSide: sides.target,
        };
      }
      return next;
    },
    [graph.edges, layout.rects],
  );

  /**
   * Keep connector sides fixed while a node is being dragged. The pins are
   * persisted when the drag ends; this only prevents unpinned edges from
   * flipping sides mid-drag.
   */
  const handleNodeDragStart = useCallback(() => {
    const pins = freezeEdgeHandles(edgeHandles);
    setFlowEdges((current) =>
      current.map((edge) => {
        const pin = pins[edge.id];
        if (!pin || !edge.data) return edge;
        if (
          edge.data.sourceSide === pin.sourceSide &&
          edge.data.targetSide === pin.targetSide
        ) {
          return edge;
        }
        return {
          ...edge,
          sourceHandle: pin.sourceSide,
          targetHandle: pin.targetSide,
          data: {
            ...edge.data,
            sourceSide: pin.sourceSide,
            targetSide: pin.targetSide,
          },
        };
      }),
    );
  }, [edgeHandles, freezeEdgeHandles]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!valid || !connection.source || !connection.target) return;
      const source = connection.source.replace(/^sg:/, '');
      const target = connection.target.replace(/^sg:/, '');
      if (source === target) return;
      const id = nextEdgeId(graph);
      const sides = resolveConnectionSides(
        source,
        target,
        connection.sourceHandle,
        connection.targetHandle,
      );
      const nextGraph = {
        ...graph,
        edges: [
          ...graph.edges,
          {
            id,
            source,
            target,
            line: 'solid' as const,
            startArrow: false,
            endArrow: true,
            ...(graph.kind === 'class'
              ? { relation: '-->', endMarker: 'arrow' as const }
              : {}),
          },
        ],
      };
      applyGraph(nextGraph, {
        edgeHandles: {
          ...edgeHandles,
          [id]: { source, target, ...sides },
        },
      });
    },
    [applyGraph, edgeHandles, graph, resolveConnectionSides, valid],
  );

  const handleReconnect = useCallback(
    (oldEdge: FlowEdgeType, connection: Connection) => {
      if (!valid || !connection.source || !connection.target) return;
      const source = connection.source.replace(/^sg:/, '');
      const target = connection.target.replace(/^sg:/, '');
      if (source === target) return;
      const oldSource = oldEdge.source.replace(/^sg:/, '');
      const oldTarget = oldEdge.target.replace(/^sg:/, '');
      const current = pinnedSides(
        { id: oldEdge.id, source: oldSource, target: oldTarget },
        edgeHandles,
      );
      const sides = resolveConnectionSides(
        source,
        target,
        connection.sourceHandle,
        connection.targetHandle,
        {
          sourceId: oldSource,
          targetId: oldTarget,
          sourceSide:
            current?.source ?? (isSide(oldEdge.sourceHandle) ? oldEdge.sourceHandle : undefined),
          targetSide:
            current?.target ?? (isSide(oldEdge.targetHandle) ? oldEdge.targetHandle : undefined),
        },
      );
      const sameSides = current
        ? current.source === sides.sourceSide && current.target === sides.targetSide
        : oldEdge.sourceHandle === sides.sourceSide &&
          oldEdge.targetHandle === sides.targetSide;
      if (source === oldEdge.source && target === oldEdge.target && sameSides) return;
      const nextEdges = graph.edges.map((edge) =>
        edge.id === oldEdge.id ? { ...edge, source, target } : edge,
      );
      applyGraph(
        { ...graph, edges: nextEdges },
        {
          edgeHandles: {
            ...edgeHandles,
            [oldEdge.id]: { source, target, ...sides },
          },
        },
      );
      setSelection({ kind: 'edge', id: oldEdge.id });
    },
    [applyGraph, edgeHandles, graph, resolveConnectionSides, setSelection, valid],
  );

  const handleMoveEnd = useCallback(
    (_: unknown, viewport: { x: number; y: number; zoom: number }) => {
      setViewport(viewport);
    },
    [setViewport],
  );

  const collectGroupMembers = useCallback(
    (subgraphId: string) => {
      const groupIds = new Set([subgraphId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const subgraph of graph.subgraphs) {
          if (subgraph.parent && groupIds.has(subgraph.parent) && !groupIds.has(subgraph.id)) {
            groupIds.add(subgraph.id);
            changed = true;
          }
        }
      }
      const memberIds = graph.nodes
        .filter((item) => item.parent && groupIds.has(item.parent))
        .map((item) => item.id);
      return { groupIds, memberIds };
    },
    [graph.nodes, graph.subgraphs],
  );

  const handleNodeDrag = useCallback(
    (_: MouseEvent | TouchEvent, node: Node) => {
      if (node.type !== 'subgraphNode') return;
      const subgraphId = node.id.replace(/^sg:/, '');
      const box = layout.subgraphs.find((item) => item.id === subgraphId);
      if (!box) return;
      const dx = node.position.x - box.x;
      const dy = node.position.y - box.y;

      const { groupIds, memberIds } = collectGroupMembers(subgraphId);
      const targets = new Map<string, Point>();
      for (const id of memberIds) {
        const layoutNode = layout.nodeMap.get(id);
        if (layoutNode) targets.set(id, { x: layoutNode.x + dx, y: layoutNode.y + dy });
      }
      for (const nested of layout.subgraphs) {
        if (nested.id === subgraphId || !groupIds.has(nested.id)) continue;
        targets.set(`sg:${nested.id}`, { x: nested.x + dx, y: nested.y + dy });
      }
      if (targets.size === 0) return;

      setFlowNodes((current) =>
        current.map((item) => {
          const target = targets.get(item.id);
          return target ? { ...item, position: target } : item;
        }),
      );
    },
    [collectGroupMembers, layout.nodeMap, layout.subgraphs],
  );

  const handleNodeDragStop = useCallback(
    (_: MouseEvent | TouchEvent, node: Node, draggedNodes: Node[]) => {
      const next: Record<string, Point> = {};
      if (autoLayout) {
        for (const layoutNode of layout.nodes) {
          next[layoutNode.id] = { x: layoutNode.x, y: layoutNode.y };
        }
      } else {
        Object.assign(next, positions);
      }

      if (node.type === 'subgraphNode') {
        const subgraphId = node.id.replace(/^sg:/, '');
        const box = layout.subgraphs.find((item) => item.id === subgraphId);
        if (!box) return;
        const dx = node.position.x - box.x;
        const dy = node.position.y - box.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

        const { memberIds } = collectGroupMembers(subgraphId);
        if (memberIds.length === 0) return;
        for (const id of memberIds) {
          const layoutNode = layout.nodeMap.get(id);
          const current = next[id] ?? (layoutNode ? { x: layoutNode.x, y: layoutNode.y } : undefined);
          if (current) next[id] = { x: current.x + dx, y: current.y + dy };
        }
        setPositions(next, freezeEdgeHandles(edgeHandles));
        return;
      }

      const movedNodes = draggedNodes.filter((dragged) => dragged.type === 'flowNode');
      if (movedNodes.length === 0) return;
      for (const dragged of movedNodes) {
        next[dragged.id] = { x: dragged.position.x, y: dragged.position.y };
      }

      const parentById = new Map<string, string | undefined>();
      for (const dragged of movedNodes) {
        const source = graph.nodes.find((item) => item.id === dragged.id);
        if (!source) continue;
        // Start/end markers are generated, not user content, so they never
        // become group members.
        if (source.shape === 'stateStart' || source.shape === 'stateEnd') continue;
        const size = layout.nodeMap.get(dragged.id);
        if (!size) continue;
        const center = {
          x: dragged.position.x + size.width / 2,
          y: dragged.position.y + size.height / 2,
        };
        const parent = deepestSubgraphAt(layout.subgraphs, center);
        if (parent !== source.parent) parentById.set(dragged.id, parent);
      }

      if (parentById.size > 0) {
        const nextNodes = graph.nodes.map((item) =>
          parentById.has(item.id) ? { ...item, parent: parentById.get(item.id) } : item,
        );
        if (parentById.size === 1) {
          const moved = graph.nodes.find((item) => parentById.has(item.id));
          const parent = parentById.get(moved?.id ?? '');
          if (moved) {
            if (parent) {
              const title =
                layout.subgraphs.find((box) => box.id === parent)?.title ?? parent;
              notify(`Added ${moved.label || moved.id} to ${title}`, 'success');
            } else {
              notify(`Removed ${moved.label || moved.id} from its group`, 'success');
            }
          }
        }
        applyGraph(
          { ...graph, nodes: nextNodes },
          { positions: next, autoLayout: false, edgeHandles: freezeEdgeHandles(edgeHandles) },
        );
        return;
      }

      setPositions(next, freezeEdgeHandles(edgeHandles));
    },
    [
      applyGraph,
      autoLayout,
      collectGroupMembers,
      edgeHandles,
      freezeEdgeHandles,
      graph,
      layout.nodeMap,
      layout.nodes,
      layout.subgraphs,
      notify,
      positions,
      setPositions,
    ],
  );

  if (graph.kind === 'sequence') {
    return <SequenceCanvas />;
  }

  const nodeCount = graph.nodes.length;
  const empty = nodeCount === 0;

  return (
    <div className="canvas-pane" ref={containerRef}>
      <MarkerDefs theme={theme} />
      <CanvasActionsContext.Provider value={canvasActions}>
        <ReactFlow<CanvasNodeType, FlowEdgeType>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={(changes: NodeChangeset<CanvasNodeType>) =>
            setFlowNodes((current) => changes.applyTo(current) as CanvasNodeType[])
          }
          onEdgesChange={(changes: EdgeChangeset<FlowEdgeType>) =>
            setFlowEdges((current) => changes.applyTo(current))
          }
          onDelete={handleDelete}
          onConnect={handleConnect}
          onReconnect={handleReconnect}
          onNodeDoubleClick={openNodeLabel}
          onEdgeDoubleClick={(event, edge) =>
            openEdgeLabel(edge.id, { x: event.clientX, y: event.clientY })
          }
          onNodeDragStart={handleNodeDragStart}
          onNodeDrag={handleNodeDrag}
          onNodeDragStop={handleNodeDragStop}
          onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => {
            const node = selectedNodes.find((item) => item.type === 'flowNode');
            const subgraph = selectedNodes.find((item) => item.type === 'subgraphNode');
            const edge = selectedEdges[0];
            const current = useUiStore.getState().selection;
            if (node) {
              if (current?.kind !== 'node' || current.id !== node.id) {
                setSelection({ kind: 'node', id: node.id });
              }
            } else if (subgraph) {
              const id = subgraph.id.replace(/^sg:/, '');
              if (current?.kind !== 'subgraph' || current.id !== id) {
                setSelection({ kind: 'subgraph', id });
              }
            } else if (edge) {
              if (current?.kind !== 'edge' || current.id !== edge.id) {
                setSelection({ kind: 'edge', id: edge.id });
              }
            } else if (current) {
              setSelection(null);
            }
          }}
          onMoveEnd={handleMoveEnd}
          onPaneClick={() => setSelection(null)}
          nodeDragThreshold={2}
          connectionMode={ConnectionMode.Loose}
          nodesDraggable={valid}
          nodesConnectable={valid}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={valid}
          edgesReconnectable={valid}
          deleteKeyCode={['Backspace', 'Delete']}
          connectionLineStyle={{ stroke: theme.accent, strokeWidth: 2 }}
          connectionLineType={undefined}
          snapToGrid
          snapGrid={[10, 10]}
          minZoom={0.15}
          maxZoom={2.5}
          fitView={!initialViewportRef.current}
          fitViewOptions={{ padding: '8%', maxZoom: 1.1 }}
          defaultViewport={initialViewportRef.current}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          selectionOnDrag={false}
          proOptions={{ hideAttribution: false }}
          defaultEdgeOptions={{ type: 'flowEdge' }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1.15}
            color={theme.grid}
            bgColor={theme.background}
          />
          <Controls showInteractive={false} position="bottom-right" />
          {minimapOpen && (
            <MiniMap
              pannable
              zoomable
              position="bottom-left"
              nodeColor={(node) =>
                node.type === 'subgraphNode' ? 'transparent' : theme.accent
              }
              nodeStrokeColor={theme.nodeStroke}
              nodeBorderRadius={4}
              maskColor={
                theme.name === 'dark' ? 'rgba(5, 9, 10, 0.62)' : 'rgba(247, 249, 248, 0.7)'
              }
              style={{ background: theme.nodeFill }}
            />
          )}
        </ReactFlow>
      </CanvasActionsContext.Provider>

      <div className="canvas-toolbar">
        <button
          type="button"
          className="canvas-tool"
          onClick={addNode}
          disabled={!valid}
          title={
            graph.kind === 'class' ? 'Add a class' : graph.kind === 'state' ? 'Add a state' : 'Add a node'
          }
        >
          <Plus size={16} />
          <span>{graph.kind === 'class' ? 'Class' : graph.kind === 'state' ? 'State' : 'Node'}</span>
        </button>
        <div className="canvas-toolbar-separator" />
        <button
          type="button"
          className="canvas-tool"
          onClick={handleAutoLayout}
          disabled={!valid || empty}
          title="Reset the layout automatically"
        >
          <Sparkles size={15} />
          <span>Auto layout</span>
        </button>
        <button
          type="button"
          className="canvas-tool icon-only"
          onClick={() => fitView({ padding: '8%', duration: 300 })}
          disabled={empty}
          title="Fit diagram to view"
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          className={`canvas-tool icon-only${minimapOpen ? ' active' : ''}`}
          onClick={toggleMinimap}
          title="Toggle minimap"
        >
          <MapIcon size={15} />
        </button>
      </div>

      {!valid && (
        <div className="canvas-banner" role="status">
          <AlertTriangle size={16} />
          <div>
            <strong>Canvas paused</strong>
            <span>Fix the highlighted syntax errors to resume editing.</span>
          </div>
        </div>
      )}

      {valid && empty && (
        <div className="canvas-empty">
          <div className="canvas-empty-art" aria-hidden="true">
            <svg viewBox="0 0 160 100" width="160" height="100">
              <defs>
                <marker
                  id="empty-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
                </marker>
              </defs>
              <rect x="8" y="30" width="54" height="30" rx="8" className="empty-shape" />
              <path
                d="M 62 45 C 82 45 84 20 104 20"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.5"
                markerEnd="url(#empty-arrow)"
                opacity="0.7"
              />
              <path
                d="M 62 45 C 82 45 84 70 104 70"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.5"
                markerEnd="url(#empty-arrow)"
                opacity="0.7"
              />
              <rect x="104" y="6" width="48" height="28" rx="8" className="empty-shape" />
              <rect x="104" y="56" width="48" height="28" rx="8" className="empty-shape" />
              <circle cx="131" cy="45" r="5" fill="var(--accent)" opacity="0.55" />
            </svg>
          </div>
          <h2>
            {graph.kind === 'class'
              ? 'Design your model'
              : graph.kind === 'state'
                ? 'Map your states'
                : 'Start with a shape'}
          </h2>
          <p>
            {graph.kind === 'class'
              ? 'Add a class, then connect classes to describe relationships.'
              : graph.kind === 'state'
                ? 'Add a state, then drag between states to describe transitions.'
                : 'Add a node and drag from its edge to connect ideas. Or just start typing.'}
          </p>
          <button type="button" className="button primary" onClick={addNode}>
            <Plus size={15} />
            {graph.kind === 'class'
              ? 'Add first class'
              : graph.kind === 'state'
                ? 'Add first state'
                : 'Add first node'}
          </button>
        </div>
      )}

      {editing && (
        <InlineLabelEditor
          key={`${editing.kind}:${editing.id}`}
          kind={editing.kind}
          initialValue={editing.value}
          x={editing.x}
          y={editing.y}
          onSave={saveLabel}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export function CanvasPane() {
  const docId = useDocumentStore((state) => state.doc?.id);
  return (
    <ReactFlowProvider>
      <CanvasBoard key={docId} />
    </ReactFlowProvider>
  );
}
