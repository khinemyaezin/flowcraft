import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Trash2, X } from 'lucide-react';
import type {
  EdgeLineStyle,
  EdgeMarker,
  GraphEdge,
  GraphModel,
  NodeShape,
  SequenceMessage,
  SequenceModel,
} from '@/core/types';
import { serializeDiagram } from '@/core/serializer';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { resolveNodeStyle } from '@/render/styles';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';
import { diagramThemes } from '@/theme';

const SHAPES: { value: NodeShape; label: string }[] = [
  { value: 'rect', label: 'Rectangle' },
  { value: 'round', label: 'Rounded' },
  { value: 'stadium', label: 'Stadium' },
  { value: 'subroutine', label: 'Subroutine' },
  { value: 'cylinder', label: 'Database' },
  { value: 'circle', label: 'Circle' },
  { value: 'diamond', label: 'Decision' },
  { value: 'hexagon', label: 'Hexagon' },
  { value: 'parallelogram', label: 'Parallelogram' },
];

const LINES: { value: EdgeLineStyle; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dotted', label: 'Dotted' },
  { value: 'thick', label: 'Thick' },
];

const RELATIONS: { value: string; label: string }[] = [
  { value: '-->', label: 'Directed association' },
  { value: '--', label: 'Association' },
  { value: '<|--', label: 'Inheritance' },
  { value: '--|>', label: 'Inheritance (reversed)' },
  { value: '..>', label: 'Dependency' },
  { value: '..|>', label: 'Realization' },
  { value: '*--', label: 'Composition' },
  { value: 'o--', label: 'Aggregation' },
];

function relationPatch(relation: string): Partial<GraphEdge> {
  const dotted = relation.includes('..');
  let startMarker: EdgeMarker | undefined;
  let endMarker: EdgeMarker | undefined;
  if (relation.startsWith('<|')) startMarker = 'triangle';
  else if (relation.startsWith('*')) startMarker = 'diamond';
  else if (relation.startsWith('o')) startMarker = 'diamondOpen';
  else if (relation.startsWith('<')) startMarker = 'arrow';
  if (relation.endsWith('|>')) endMarker = 'triangle';
  else if (relation.endsWith('*')) endMarker = 'diamond';
  else if (relation.endsWith('o')) endMarker = 'diamondOpen';
  else if (relation.endsWith('>')) endMarker = 'arrow';
  return {
    relation,
    line: dotted ? 'dotted' : 'solid',
    startMarker,
    endMarker,
    startArrow: Boolean(startMarker),
    endArrow: Boolean(endMarker),
  };
}

function toHex(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [r, g, b] = trimmed.slice(1);
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function ColorField({
  label,
  value,
  custom,
  disabled,
  onChange,
  onReset,
}: {
  label: string;
  value: string;
  custom: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="color-field">
      <span className="field-label">{label}</span>
      <div className="color-control">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-label={`${label} color`}
        />
        <span className="color-value">{value.toUpperCase()}</span>
        {custom && (
          <button
            type="button"
            className="color-reset"
            onClick={onReset}
            title={`Reset ${label.toLowerCase()}`}
            aria-label={`Reset ${label.toLowerCase()}`}
          >
            <X size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

export function Inspector() {
  const inspectorOpen = useUiStore((state) => state.inspectorOpen);
  const selection = useUiStore((state) => state.selection);
  const setSelection = useUiStore((state) => state.setSelection);
  const setInspectorOpen = useUiStore((state) => state.setInspectorOpen);
  const themeName = useUiStore((state) => state.theme);
  const commit = useDocumentStore((state) => state.commit);
  const { graph, valid } = useDiagram();
  const theme = diagramThemes[themeName];
  const sequence = graph.sequence;

  const node =
    selection?.kind === 'node' ? graph.nodes.find((item) => item.id === selection.id) : undefined;
  const edge =
    selection?.kind === 'edge' ? graph.edges.find((item) => item.id === selection.id) : undefined;
  const subgraph =
    selection?.kind === 'subgraph'
      ? graph.subgraphs.find((item) => item.id === selection.id)
      : undefined;
  const actor =
    selection?.kind === 'actor'
      ? sequence?.actors.find((item) => item.id === selection.id)
      : undefined;
  const message =
    selection?.kind === 'message'
      ? sequence?.events.find(
          (event) => event.kind === 'message' && event.message.id === selection.id,
        )
      : undefined;
  const note =
    selection?.kind === 'note'
      ? sequence?.events.find((event) => event.kind === 'note' && event.note.id === selection.id)
      : undefined;
  const messageValue = message?.kind === 'message' ? message.message : undefined;
  const noteValue = note?.kind === 'note' ? note.note : undefined;

  useEffect(() => {
    if (
      inspectorOpen &&
      selection &&
      !node &&
      !edge &&
      !subgraph &&
      !actor &&
      !messageValue &&
      !noteValue
    ) {
      setSelection(null);
      setInspectorOpen(false);
    }
  }, [
    actor,
    edge,
    inspectorOpen,
    messageValue,
    node,
    noteValue,
    selection,
    setInspectorOpen,
    setSelection,
    subgraph,
  ]);

  if (
    !inspectorOpen ||
    !selection ||
    (!node && !edge && !subgraph && !actor && !messageValue && !noteValue)
  ) {
    return null;
  }

  const updateGraph = (next: GraphModel, mode: 'typing' | 'force' = 'force') => {
    commit({ text: serializeDiagram(next) }, mode);
  };

  const updateNode = (patch: Partial<NonNullable<typeof node>>, mode: 'typing' | 'force' = 'force') => {
    if (!node) return;
    updateGraph(
      {
        ...graph,
        nodes: graph.nodes.map((item) => (item.id === node.id ? { ...item, ...patch } : item)),
      },
      mode,
    );
  };

  const updateNodeStyle = (key: string, value: string, mode: 'typing' | 'force') => {
    if (!node) return;
    updateNode({ style: { ...node.style, [key]: value } }, mode);
  };

  const clearNodeStyle = (key: string) => {
    if (!node) return;
    const nextStyle = { ...node.style };
    delete nextStyle[key];
    updateNode({ style: nextStyle });
  };

  const updateEdge = (
    patch: Partial<NonNullable<typeof edge>>,
    mode: 'typing' | 'force' = 'force',
  ) => {
    if (!edge) return;
    updateGraph(
      {
        ...graph,
        edges: graph.edges.map((item) => (item.id === edge.id ? { ...item, ...patch } : item)),
      },
      mode,
    );
  };

  const updateSubgraph = (title: string, mode: 'typing' | 'force' = 'force') => {
    if (!subgraph) return;
    updateGraph(
      {
        ...graph,
        subgraphs: graph.subgraphs.map((item) =>
          item.id === subgraph.id ? { ...item, title } : item,
        ),
      },
      mode,
    );
  };

  const updateSequence = (next: SequenceModel) => {
    updateGraph({ ...graph, sequence: next });
  };

  const updateActor = (label: string, mode: 'typing' | 'force' = 'force') => {
    if (!actor || !sequence) return;
    updateGraph(
      {
        ...graph,
        sequence: {
          ...sequence,
          actors: sequence.actors.map((item) =>
            item.id === actor.id ? { ...item, label } : item,
          ),
        },
      },
      mode,
    );
  };

  const updateMessage = (
    patch: Partial<SequenceMessage>,
    mode: 'typing' | 'force' = 'force',
  ) => {
    if (!messageValue || !sequence) return;
    updateGraph(
      {
        ...graph,
        sequence: {
          ...sequence,
          events: sequence.events.map((event) =>
            event.kind === 'message' && event.message.id === messageValue.id
              ? { ...event, message: { ...event.message, ...patch } }
              : event,
          ),
        },
      },
      mode,
    );
  };

  const updateNote = (
    patch: { text?: string; placement?: 'over' | 'left' | 'right' },
    mode: 'typing' | 'force' = 'force',
  ) => {
    if (!noteValue || !sequence) return;
    updateGraph(
      {
        ...graph,
        sequence: {
          ...sequence,
          events: sequence.events.map((event) =>
            event.kind === 'note' && event.note.id === noteValue.id
              ? { ...event, note: { ...event.note, ...patch } }
              : event,
          ),
        },
      },
      mode,
    );
  };

  const deleteSelected = () => {
    if (node) {
      const doc = useDocumentStore.getState().doc;
      const positions = { ...(doc?.positions ?? {}) };
      delete positions[node.id];
      const edgeHandles = Object.fromEntries(
        Object.entries(doc?.edgeHandles ?? {}).filter(
          ([, pin]) => pin.source !== node.id && pin.target !== node.id,
        ),
      );
      commit(
        {
          text: serializeDiagram({
            ...graph,
            nodes: graph.nodes.filter((item) => item.id !== node.id),
            edges: graph.edges.filter(
              (item) => item.source !== node.id && item.target !== node.id,
            ),
          }),
          positions,
          edgeHandles,
        },
        'force',
      );
    } else if (edge) {
      const doc = useDocumentStore.getState().doc;
      const edgeHandles = { ...(doc?.edgeHandles ?? {}) };
      delete edgeHandles[edge.id];
      commit(
        {
          text: serializeDiagram({
            ...graph,
            edges: graph.edges.filter((item) => item.id !== edge.id),
          }),
          edgeHandles,
        },
        'force',
      );
    } else if (subgraph) {
      commit(
        {
          text: serializeDiagram({
            ...graph,
            subgraphs: graph.subgraphs
              .filter((item) => item.id !== subgraph.id)
              .map((item) =>
                item.parent === subgraph.id ? { ...item, parent: subgraph.parent } : item,
              ),
            nodes: graph.nodes.map((item) =>
              item.parent === subgraph.id ? { ...item, parent: subgraph.parent } : item,
            ),
          }),
        },
        'force',
      );
    } else if (actor && sequence) {
      const id = actor.id;
      updateSequence({
        actors: sequence.actors.filter((item) => item.id !== id),
        events: sequence.events
          .filter(
            (event) =>
              event.kind !== 'message' ||
              (event.message.from !== id && event.message.to !== id),
          )
          .map((event) => {
            if (event.kind !== 'note') return event;
            const over = event.note.over.filter((actorId) => actorId !== id);
            return over.length ? { ...event, note: { ...event.note, over } } : null;
          })
          .filter((event): event is NonNullable<typeof event> => event !== null),
      });
    } else if (messageValue && sequence) {
      updateSequence({
        ...sequence,
        events: sequence.events.filter(
          (event) => event.kind !== 'message' || event.message.id !== messageValue.id,
        ),
      });
    } else if (noteValue && sequence) {
      updateSequence({
        ...sequence,
        events: sequence.events.filter(
          (event) => event.kind !== 'note' || event.note.id !== noteValue.id,
        ),
      });
    }
    setSelection(null);
    setInspectorOpen(false);
  };

  const resolved = node ? resolveNodeStyle(node, graph.classDefs, theme) : null;
  const fill = resolved ? toHex(node?.style.fill ?? resolved.fill, theme.nodeFill) : theme.nodeFill;
  const stroke = resolved
    ? toHex(node?.style.stroke ?? resolved.stroke, theme.nodeStroke)
    : theme.nodeStroke;
  const textColor = resolved
    ? toHex(node?.style.color ?? resolved.textColor, theme.nodeText)
    : theme.nodeText;

  const title = node
    ? graph.kind === 'class'
      ? 'Class'
      : graph.kind === 'state'
        ? 'State'
        : 'Node'
    : edge
      ? graph.kind === 'class'
        ? 'Relation'
        : 'Connection'
      : subgraph
        ? 'Group'
        : actor
          ? 'Participant'
          : messageValue
            ? 'Message'
            : 'Note';

  const deleteLabel = node
    ? graph.kind === 'class'
      ? 'class'
      : graph.kind === 'state'
        ? 'state'
        : 'node'
    : edge
      ? 'relation'
      : subgraph
        ? 'group'
        : actor
          ? 'participant'
          : 'item';

  return (
    <aside className="inspector" aria-label="Selection inspector">
      <div className="inspector-header">
        <div>
          <span className="eyebrow">Inspector</span>
          <h3>{title}</h3>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => {
            setSelection(null);
            setInspectorOpen(false);
          }}
          aria-label="Close inspector"
          title="Close inspector"
        >
          <X size={16} />
        </button>
      </div>

      {!valid && (
        <div className="inspector-warning">
          The source has syntax errors. Fix them before editing properties.
        </div>
      )}

      <div className="inspector-body">
        <div className="inspector-id-row">
          <span className="field-label">ID</span>
          <code>{node?.id ?? edge?.id ?? subgraph?.id ?? actor?.id ?? messageValue?.id ?? noteValue?.id}</code>
          {node?.classes.length ? (
            <div className="class-chips">
              {node.classes.map((className) => (
                <span className="class-chip" key={className}>
                  {className}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {node && (
          <>
            <label className="field">
              <span className="field-label">
                {graph.kind === 'class' ? 'Class name' : 'Label'}
              </span>
              <textarea
                value={node.label}
                rows={2}
                onChange={(event) => updateNode({ label: event.target.value }, 'typing')}
                disabled={!valid}
                placeholder={graph.kind === 'class' ? 'Class name' : 'Node label'}
              />
            </label>
            {graph.kind === 'class' && (
              <label className="field">
                <span className="field-label">Members</span>
                <textarea
                  className="members-editor"
                  value={(node.members ?? []).join('\n')}
                  rows={7}
                  onChange={(event) =>
                    updateNode({ members: event.target.value.split('\n') }, 'typing')
                  }
                  disabled={!valid}
                  placeholder={'+String name\n+method()'}
                />
                <span className="field-hint">One attribute or method per line.</span>
              </label>
            )}
            {graph.kind === 'flowchart' && (
              <div className="field">
                <span className="field-label">Shape</span>
                <select
                  value={node.shape}
                  onChange={(event) =>
                    updateNode({ shape: event.target.value as NodeShape }, 'force')
                  }
                  disabled={!valid}
                >
                  {SHAPES.map((shape) => (
                    <option key={shape.value} value={shape.value}>
                      {shape.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field-section">
              <div className="field-section-title">Appearance</div>
              <ColorField
                label="Fill"
                value={fill}
                custom={Boolean(node.style.fill)}
                disabled={!valid}
                onChange={(value) => updateNodeStyle('fill', value, 'typing')}
                onReset={() => clearNodeStyle('fill')}
              />
              <ColorField
                label="Border"
                value={stroke}
                custom={Boolean(node.style.stroke)}
                disabled={!valid}
                onChange={(value) => updateNodeStyle('stroke', value, 'typing')}
                onReset={() => clearNodeStyle('stroke')}
              />
              <ColorField
                label="Text"
                value={textColor}
                custom={Boolean(node.style.color)}
                disabled={!valid}
                onChange={(value) => updateNodeStyle('color', value, 'typing')}
                onReset={() => clearNodeStyle('color')}
              />
            </div>
          </>
        )}

        {edge && (
          <>
            <label className="field">
              <span className="field-label">Label</span>
              <input
                value={edge.label ?? ''}
                onChange={(event) =>
                  updateEdge({ label: event.target.value || undefined }, 'typing')
                }
                disabled={!valid}
                placeholder="Optional label"
              />
            </label>
            {graph.kind === 'class' ? (
              <div className="field">
                <span className="field-label">Relationship</span>
                <select
                  value={edge.relation ?? '-->'}
                  onChange={(event) => {
                    const relation = event.target.value;
                    updateEdge(relationPatch(relation), 'force');
                  }}
                  disabled={!valid}
                >
                  {RELATIONS.map((relation) => (
                    <option key={relation.value} value={relation.value}>
                      {relation.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="field">
                  <span className="field-label">Line</span>
                  <div className="segmented">
                    {LINES.map((line) => (
                      <button
                        key={line.value}
                        type="button"
                        className={edge.line === line.value ? 'active' : ''}
                        onClick={() => updateEdge({ line: line.value }, 'force')}
                        disabled={!valid}
                        aria-pressed={edge.line === line.value}
                      >
                        {line.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span className="field-label">Arrowheads</span>
                  <div className="arrow-toggles">
                    <button
                      type="button"
                      className={`arrow-toggle${edge.startArrow ? ' active' : ''}`}
                      onClick={() => updateEdge({ startArrow: !edge.startArrow }, 'force')}
                      disabled={!valid || edge.line !== 'solid'}
                      aria-pressed={edge.startArrow}
                      title={
                        edge.line === 'solid'
                          ? 'Toggle the start arrowhead'
                          : 'Start arrowheads are supported on solid lines only'
                      }
                    >
                      <ArrowLeft size={14} />
                      Start
                    </button>
                    <button
                      type="button"
                      className={`arrow-toggle${edge.endArrow ? ' active' : ''}`}
                      onClick={() => updateEdge({ endArrow: !edge.endArrow }, 'force')}
                      disabled={!valid}
                      aria-pressed={edge.endArrow}
                      title="Toggle the end arrowhead"
                    >
                      End
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {subgraph && (
          <>
            <label className="field">
              <span className="field-label">Group title</span>
              <input
                value={subgraph.title}
                onChange={(event) => updateSubgraph(event.target.value, 'typing')}
                disabled={!valid}
                placeholder="Group title"
              />
            </label>
            <p className="inspector-tip">
              Drag the group on the canvas to move it and its contents, or drop nodes on it to
              add them. Drag a member out to remove it. Drag a handle to connect a relationship
              to the group.
            </p>
          </>
        )}

        {actor && (
          <label className="field">
            <span className="field-label">Participant label</span>
            <input
              value={actor.label}
              onChange={(event) => updateActor(event.target.value, 'typing')}
              disabled={!valid}
              placeholder="Participant name"
            />
          </label>
        )}

        {messageValue && (
          <>
            <label className="field">
              <span className="field-label">Message</span>
              <textarea
                value={messageValue.text}
                rows={2}
                onChange={(event) => updateMessage({ text: event.target.value }, 'typing')}
                disabled={!valid}
                placeholder="Message text"
              />
            </label>
            <div className="field">
              <span className="field-label">Line</span>
              <div className="segmented">
                <button
                  type="button"
                  className={messageValue.line === 'solid' ? 'active' : ''}
                  onClick={() => updateMessage({ line: 'solid' })}
                  disabled={!valid}
                  aria-pressed={messageValue.line === 'solid'}
                >
                  Solid
                </button>
                <button
                  type="button"
                  className={messageValue.line === 'dotted' ? 'active' : ''}
                  onClick={() => updateMessage({ line: 'dotted' })}
                  disabled={!valid}
                  aria-pressed={messageValue.line === 'dotted'}
                >
                  Dotted
                </button>
              </div>
            </div>
            <div className="field">
              <span className="field-label">Arrowhead</span>
              <select
                value={messageValue.arrow}
                onChange={(event) =>
                  updateMessage({ arrow: event.target.value as SequenceMessage['arrow'] })
                }
                disabled={!valid}
              >
                <option value="none">No arrow</option>
                <option value="arrow">Filled arrow</option>
                <option value="open">Open arrow</option>
                <option value="cross">Cross</option>
              </select>
            </div>
          </>
        )}

        {noteValue && (
          <>
            <label className="field">
              <span className="field-label">Note</span>
              <textarea
                value={noteValue.text}
                rows={3}
                onChange={(event) => updateNote({ text: event.target.value }, 'typing')}
                disabled={!valid}
                placeholder="Note text"
              />
            </label>
            <div className="field">
              <span className="field-label">Placement</span>
              <select
                value={noteValue.placement}
                onChange={(event) =>
                  updateNote({ placement: event.target.value as 'over' | 'left' | 'right' })
                }
                disabled={!valid}
              >
                <option value="over">Over participants</option>
                <option value="left">Left of participant</option>
                <option value="right">Right of participant</option>
              </select>
            </div>
          </>
        )}
      </div>

      <div className="inspector-footer">
        <button
          type="button"
          className="button danger-ghost"
          onClick={deleteSelected}
          disabled={!valid}
        >
          <Trash2 size={14} />
          Delete {deleteLabel}
        </button>
        <p className="inspector-tip">
          {edge
            ? 'Tip: drag either endpoint dot of the selected connection onto another node to rewire it.'
            : 'Tip: double-click any shape, edge label, participant, message, or note to edit it.'}
        </p>
      </div>
    </aside>
  );
}
