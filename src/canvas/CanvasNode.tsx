import { memo } from 'react';
import {
  Handle,
  Position,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import type { ResolvedNodeStyle } from '@/render/styles';
import { getShapeGeometry } from '@/render/shapeGeometry';
import { classSections, FONT_FAMILY } from '@/layout/measure';

export interface FlowNodeData extends Record<string, unknown> {
  width: number;
  height: number;
  label: string;
  shape: string;
  lines: string[];
  members?: string[];
  style: ResolvedNodeStyle;
  selectedColor: string;
}

export type FlowNodeType = Node<FlowNodeData, 'flowNode'>;

export interface SubgraphNodeData extends Record<string, unknown> {
  width: number;
  height: number;
  title: string;
}

export type SubgraphNodeType = Node<SubgraphNodeData, 'subgraphNode'>;

function NodeLabel({
  lines,
  width,
  height,
  color,
  fontSize,
}: {
  lines: string[];
  width: number;
  height: number;
  color: string;
  fontSize: number;
}) {
  const lineHeight = Math.max(16, fontSize * 1.45);
  const total = lines.length * lineHeight;
  const firstY = height / 2 - total / 2 + lineHeight * 0.72;
  return (
    <text
      x={width / 2}
      y={firstY}
      textAnchor="middle"
      fontFamily={FONT_FAMILY}
      fontSize={fontSize}
      fontWeight={500}
      fill={color}
      pointerEvents="none"
      style={{ userSelect: 'none' }}
    >
      {lines.map((line, index) => (
        <tspan key={`${line}-${index}`} x={width / 2} y={firstY + index * lineHeight}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function ClassBody({
  width,
  height,
  lines,
  members,
  style,
}: {
  width: number;
  height: number;
  lines: string[];
  members: string[];
  style: ResolvedNodeStyle;
}) {
  const sections = classSections(members);
  const headerHeight =
    10 + sections.annotations.length * 15 + lines.length * 19 + 8;
  const attrsTop = headerHeight + 16;
  const attrSectionHeight = sections.attributes.length * 18;
  const methodDividerY = headerHeight + attrSectionHeight + 10;
  const methodsTop = methodDividerY + 14;

  return (
    <>
      <rect
        x={0.75}
        y={0.75}
        width={Math.max(0, width - 1.5)}
        height={Math.max(0, height - 1.5)}
        rx={3}
        fill={style.fill}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        strokeDasharray={style.strokeDasharray}
        opacity={style.opacity}
      />
      <line
        x1={1}
        y1={headerHeight}
        x2={width - 1}
        y2={headerHeight}
        stroke={style.stroke}
        strokeWidth={1}
        opacity={0.85}
      />
      <text
        x={width / 2}
        textAnchor="middle"
        fontFamily={FONT_FAMILY}
        fontSize={11}
        fontStyle="italic"
        fill={style.textColor}
        opacity={0.8}
        pointerEvents="none"
      >
        {sections.annotations.map((line, index) => (
          <tspan key={`${line}-${index}`} x={width / 2} y={10 + 12 + index * 15}>
            {line}
          </tspan>
        ))}
      </text>
      <text
        x={width / 2}
        textAnchor="middle"
        fontFamily={FONT_FAMILY}
        fontSize={13.5}
        fontWeight={600}
        fill={style.textColor}
        pointerEvents="none"
      >
        {lines.map((line, index) => (
          <tspan
            key={`${line}-${index}`}
            x={width / 2}
            y={10 + sections.annotations.length * 15 + 14 + index * 19}
          >
            {line}
          </tspan>
        ))}
      </text>
      <text
        x={12}
        fontFamily={FONT_FAMILY}
        fontSize={11.5}
        fill={style.textColor}
        pointerEvents="none"
      >
        {sections.attributes.map((line, index) => (
          <tspan key={`${line}-${index}`} x={12} y={attrsTop + index * 18}>
            {line}
          </tspan>
        ))}
      </text>
      {sections.attributes.length > 0 && sections.methods.length > 0 && (
        <line
          x1={1}
          y1={methodDividerY}
          x2={width - 1}
          y2={methodDividerY}
          stroke={style.stroke}
          strokeWidth={1}
          opacity={0.65}
        />
      )}
      <text
        x={12}
        fontFamily={FONT_FAMILY}
        fontSize={11.5}
        fill={style.textColor}
        pointerEvents="none"
      >
        {sections.methods.map((line, index) => (
          <tspan
            key={`${line}-${index}`}
            x={12}
            y={
              (sections.attributes.length > 0 ? methodDividerY + 14 : headerHeight + 16) +
              index * 18
            }
          >
            {line}
          </tspan>
        ))}
      </text>
    </>
  );
}

export const CanvasNode = memo(function CanvasNode({
  data,
  selected,
}: NodeProps<FlowNodeType>) {
  const { width, height, shape, lines, members = [], style, selectedColor } = data;
  const pseudo = shape === 'stateStart' || shape === 'stateEnd';
  const geometry = getShapeGeometry(shape, width, height);
  const stroke = selected ? selectedColor : style.stroke;
  const strokeWidth = selected ? Math.max(2.2, style.strokeWidth) : style.strokeWidth;

  return (
    <div
      className={`flow-node${selected ? ' is-selected' : ''}${shape === 'class' ? ' is-class' : ''}`}
      style={{ width, height }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} overflow="visible">
        {shape === 'class' ? (
          <ClassBody
            width={width}
            height={height}
            lines={lines}
            members={members}
            style={style}
          />
        ) : pseudo ? (
          shape === 'stateStart' ? (
            <circle
              cx={width / 2}
              cy={height / 2}
              r={Math.min(width, height) / 2 - 1.5}
              fill={style.textColor}
              stroke={stroke}
              strokeWidth={strokeWidth}
            />
          ) : (
            <>
              <circle
                cx={width / 2}
                cy={height / 2}
                r={Math.min(width, height) / 2 - 1.5}
                fill={style.fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
              />
              <circle
                cx={width / 2}
                cy={height / 2}
                r={Math.min(width, height) / 2 - 7}
                fill={style.textColor}
                stroke="none"
              />
            </>
          )
        ) : (
          <>
            {geometry.kind === 'rect' && (
              <rect
                x={0.75}
                y={0.75}
                width={Math.max(0, width - 1.5)}
                height={Math.max(0, height - 1.5)}
                rx={geometry.rx}
                fill={style.fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={style.strokeDasharray}
                opacity={style.opacity}
              />
            )}
            {geometry.kind === 'ellipse' && (
              <ellipse
                cx={width / 2}
                cy={height / 2}
                rx={Math.max(0, width / 2 - 0.75)}
                ry={Math.max(0, height / 2 - 0.75)}
                fill={style.fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={style.strokeDasharray}
                opacity={style.opacity}
              />
            )}
            {geometry.kind === 'subroutine' && (
              <>
                <rect
                  x={0.75}
                  y={0.75}
                  width={Math.max(0, width - 1.5)}
                  height={Math.max(0, height - 1.5)}
                  rx={3}
                  fill={style.fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={style.strokeDasharray}
                  opacity={style.opacity}
                />
                <line
                  x1={geometry.inset}
                  y1={1}
                  x2={geometry.inset}
                  y2={height - 1}
                  stroke={stroke}
                  strokeWidth={style.strokeWidth}
                  opacity={style.opacity}
                />
                <line
                  x1={width - geometry.inset}
                  y1={1}
                  x2={width - geometry.inset}
                  y2={height - 1}
                  stroke={stroke}
                  strokeWidth={style.strokeWidth}
                  opacity={style.opacity}
                />
              </>
            )}
            {geometry.kind === 'cylinder' && (
              <>
                <path
                  d={geometry.d}
                  fill={style.fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={style.strokeDasharray}
                  opacity={style.opacity}
                />
                <path
                  d={geometry.cap}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={style.strokeWidth}
                  opacity={style.opacity}
                />
              </>
            )}
            {geometry.kind === 'path' && (
              <path
                d={geometry.d}
                fill={style.fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={style.strokeDasharray}
                opacity={style.opacity}
              />
            )}
            <NodeLabel
              lines={lines}
              width={width}
              height={height}
              color={style.textColor}
              fontSize={style.fontSize}
            />
          </>
        )}
      </svg>
      <Handle type="source" position={Position.Top} id="top" className="flow-handle" />
      <Handle type="source" position={Position.Right} id="right" className="flow-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="flow-handle" />
      <Handle type="source" position={Position.Left} id="left" className="flow-handle" />
    </div>
  );
});

export const CanvasSubgraph = memo(function CanvasSubgraph({
  data,
  selected,
}: NodeProps<SubgraphNodeType>) {
  const { width, height, title } = data;
  return (
    <div className={`flow-subgraph${selected ? ' is-selected' : ''}`} style={{ width, height }}>
      <span className="flow-subgraph-title">{title}</span>
      <Handle type="source" position={Position.Top} id="top" className="flow-handle" />
      <Handle type="source" position={Position.Right} id="right" className="flow-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="flow-handle" />
      <Handle type="source" position={Position.Left} id="left" className="flow-handle" />
    </div>
  );
});
