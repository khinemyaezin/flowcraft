export type Direction = 'TB' | 'TD' | 'BT' | 'LR' | 'RL';

export type DiagramKind = 'flowchart' | 'class' | 'state' | 'sequence';

export type NodeShape =
  | 'rect'
  | 'round'
  | 'stadium'
  | 'subroutine'
  | 'cylinder'
  | 'circle'
  | 'diamond'
  | 'hexagon'
  | 'parallelogram'
  | 'class'
  | 'stateStart'
  | 'stateEnd';

export type EdgeLineStyle = 'solid' | 'dotted' | 'thick';

/** Side of a node or subgraph that an edge endpoint attaches to. */
export type ConnectorSide = 'top' | 'right' | 'bottom' | 'left';

/** Manual connector pin for one edge. Endpoints guard against stale edge ids. */
export interface EdgeHandlePin {
  source: string;
  target: string;
  sourceSide: ConnectorSide;
  targetSide: ConnectorSide;
}

/** UML-style arrowheads used by class diagrams. */
export type EdgeMarker = 'arrow' | 'triangle' | 'diamond' | 'diamondOpen';

export interface GraphNode {
  id: string;
  label: string;
  shape: NodeShape;
  parent?: string;
  classes: string[];
  style: Record<string, string>;
  /** Class diagram attributes, methods and separators. */
  members?: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  line: EdgeLineStyle;
  startArrow: boolean;
  endArrow: boolean;
  startMarker?: EdgeMarker;
  endMarker?: EdgeMarker;
  /** Original class diagram operator, kept for a lossless round trip. */
  relation?: string;
  /** Class diagram multiplicities written beside the endpoints. */
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
}

export interface Subgraph {
  id: string;
  title: string;
  parent?: string;
}

export interface ClassDef {
  name: string;
  styles: Record<string, string>;
}

export interface SequenceActor {
  id: string;
  label: string;
  kind: 'participant' | 'actor';
}

export type SequenceArrow = 'none' | 'arrow' | 'open' | 'cross';

export interface SequenceMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  line: 'solid' | 'dotted';
  arrow: SequenceArrow;
}

export interface SequenceNote {
  id: string;
  over: string[];
  text: string;
  placement: 'over' | 'left' | 'right';
}

export type SequenceEvent =
  | { kind: 'message'; message: SequenceMessage }
  | { kind: 'note'; note: SequenceNote };

export interface SequenceModel {
  actors: SequenceActor[];
  events: SequenceEvent[];
}

export interface GraphModel {
  kind: DiagramKind;
  direction: Direction;
  nodes: GraphNode[];
  edges: GraphEdge[];
  subgraphs: Subgraph[];
  classDefs: ClassDef[];
  sequence?: SequenceModel;
}

export interface Diagnostic {
  message: string;
  line: number;
  col: number;
  endLine?: number;
  endCol?: number;
  severity: 'error' | 'warning';
}

export interface ParseResult {
  graph: GraphModel;
  diagnostics: Diagnostic[];
  valid: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface DiagramDocument {
  id: string;
  title: string;
  text: string;
  /** Manual node positions, keyed by node id. */
  positions: Record<string, Point>;
  /** Manual edge connector sides, keyed by edge id. */
  edgeHandles?: Record<string, EdgeHandlePin>;
  viewport?: { x: number; y: number; zoom: number };
  autoLayout: boolean;
  version: 1;
  createdAt: number;
  updatedAt: number;
}

export interface DocumentMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export const EMPTY_GRAPH: GraphModel = {
  kind: 'flowchart',
  direction: 'TD',
  nodes: [],
  edges: [],
  subgraphs: [],
  classDefs: [],
};

export const DEFAULT_TEXT = `flowchart TD
  A["Start"] --> B{"Is it working?"}
  B -->|Yes| C["Ship it 🚀"]
  B -->|No| D["Debug"]
  D --> E["Read the docs"]
  E --> B
  C --> F(["Celebrate"])
`;
