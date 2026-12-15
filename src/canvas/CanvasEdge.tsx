import { useContext, memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  useInternalNode,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { ConnectorSide, EdgeLineStyle } from '@/core/types';
import { splitLabelLines } from '@/layout/measure';
import {
  computeEdgeGeometry,
  selfLoopGeometry,
  type Rect,
} from '@/layout/edge-routing';
import { CanvasActionsContext } from './canvasContext';

export interface FlowEdgeData extends Record<string, unknown> {
  label?: string;
  line: EdgeLineStyle;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  labelBg: string;
  labelText: string;
  selectedStroke: string;
  sourceSide: ConnectorSide;
  targetSide: ConnectorSide;
}

export type FlowEdgeType = Edge<FlowEdgeData, 'flowEdge'>;

function rectOf(node: ReturnType<typeof useInternalNode>): Rect | null {
  if (!node) return null;
  const width = node.measured.width ?? 0;
  const height = node.measured.height ?? 0;
  if (!width || !height) return null;
  return {
    x: node.internals.positionAbsolute.x,
    y: node.internals.positionAbsolute.y,
    width,
    height,
  };
}

export const CanvasEdge = memo(function CanvasEdge({
  id,
  source,
  target,
  selected,
  data,
  markerEnd,
  markerStart,
}: EdgeProps<FlowEdgeType>) {
  const actions = useContext(CanvasActionsContext);
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const sourceRect = rectOf(sourceNode);
  const targetRect = rectOf(targetNode);

  if (!sourceRect || !targetRect) return null;

  const geometry =
    source === target
      ? selfLoopGeometry(sourceRect)
      : computeEdgeGeometry(
          sourceRect,
          targetRect,
          data?.sourceSide && data?.targetSide
            ? { source: data.sourceSide, target: data.targetSide }
            : undefined,
        );
  const stroke = selected ? data?.selectedStroke : data?.stroke;
  const strokeWidth = data?.strokeWidth ?? 1.7;
  const dash = data?.dash;
  const labelLines = data?.label ? splitLabelLines(data.label) : [];

  return (
    <>
      <BaseEdge
        id={id}
        path={geometry.path}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={20}
        style={{
          stroke,
          strokeWidth,
          strokeDasharray: dash,
          transition: 'stroke 120ms ease',
        }}
      />
      {data?.label ? (
        <EdgeLabelRenderer>
          <div
            className={`edge-label nodrag nopan${selected ? ' is-selected' : ''}`}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${geometry.labelX}px, ${geometry.labelY}px)`,
              pointerEvents: 'all',
              background: data.labelBg,
              color: data.labelText,
            }}
            title="Double-click to edit the label"
            onDoubleClick={(event) => {
              event.stopPropagation();
              actions?.editEdgeLabel(id, { x: event.clientX, y: event.clientY });
            }}
          >
            {labelLines.map((line, index) => (
              <span key={`${line}-${index}`}>
                {line}
                {index < labelLines.length - 1 ? <br /> : null}
              </span>
            ))}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
});
