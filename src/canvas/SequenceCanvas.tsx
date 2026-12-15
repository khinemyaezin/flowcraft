import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  MessageSquarePlus,
  StickyNote,
  UserPlus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { nextSequenceEventId, serializeDiagram } from '@/core/serializer';
import type { SequenceModel } from '@/core/types';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';
import { diagramThemes } from '@/theme';
import { measureText, wrapLabel } from '@/layout/measure';
import { InlineLabelEditor } from './InlineLabelEditor';

interface EditingSequence {
  kind: 'actor' | 'message' | 'note';
  id: string;
  value: string;
  x: number;
  y: number;
}

export function SequenceCanvas() {
  const { graph, layout, valid } = useDiagram();
  const commit = useDocumentStore((state) => state.commit);
  const docId = useDocumentStore((state) => state.doc?.id);
  const selection = useUiStore((state) => state.selection);
  const setSelection = useUiStore((state) => state.setSelection);
  const themeName = useUiStore((state) => state.theme);
  const theme = diagramThemes[themeName];
  const [editing, setEditing] = useState<EditingSequence | null>(null);
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sequence = layout.sequence;
  const model = graph.sequence ?? { actors: [], events: [] };

  const fitSequence = useCallback(() => {
    const element = scrollRef.current;
    if (!element || !sequence) return;
    const availableWidth = Math.max(160, element.clientWidth - 64);
    const availableHeight = Math.max(160, element.clientHeight - 156);
    const next = Math.min(
      1.15,
      availableWidth / sequence.width,
      availableHeight / sequence.height,
    );
    setZoom(Math.max(0.35, next));
    element.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
  }, [sequence]);

  const updateSequence = useCallback(
    (next: SequenceModel) => {
      commit({ text: serializeDiagram({ ...graph, sequence: next }) }, 'force');
    },
    [commit, graph],
  );

  const removeSelection = useCallback(() => {
    if (!selection || !valid) return;
    if (selection.kind === 'message') {
      updateSequence({
        ...model,
        events: model.events.filter(
          (event) => event.kind !== 'message' || event.message.id !== selection.id,
        ),
      });
    } else if (selection.kind === 'note') {
      updateSequence({
        ...model,
        events: model.events.filter(
          (event) => event.kind !== 'note' || event.note.id !== selection.id,
        ),
      });
    } else if (selection.kind === 'actor') {
      const id = selection.id;
      updateSequence({
        actors: model.actors.filter((actor) => actor.id !== id),
        events: model.events
          .filter((event) => event.kind !== 'message' || (event.message.from !== id && event.message.to !== id))
          .map((event) => {
            if (event.kind !== 'note') return event;
            const over = event.note.over.filter((actorId) => actorId !== id);
            return over.length ? { ...event, note: { ...event.note, over } } : null;
          })
          .filter((event): event is NonNullable<typeof event> => event !== null),
      });
    } else {
      return;
    }
    setSelection(null);
    setEditing(null);
  }, [model, selection, setSelection, updateSequence, valid]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (selection?.kind === 'actor' || selection?.kind === 'message' || selection?.kind === 'note') {
        event.preventDefault();
        removeSelection();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [removeSelection, selection]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => fitSequence());
    return () => cancelAnimationFrame(frame);
    // Fit once per document when the sequence canvas mounts; later edits keep
    // the user's current zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);

  if (!sequence) return null;

  const addParticipant = () => {
    if (!valid) return;
    let index = model.actors.length + 1;
    let id = `P${index}`;
    const used = new Set(model.actors.map((actor) => actor.id));
    while (used.has(id)) {
      index += 1;
      id = `P${index}`;
    }
    updateSequence({
      ...model,
      actors: [...model.actors, { id, label: `Participant ${index}`, kind: 'participant' }],
    });
    setSelection({ kind: 'actor', id });
  };

  const addMessage = () => {
    if (!valid) return;
    let next = model;
    if (next.actors.length === 0) {
      next = {
        ...next,
        actors: [
          { id: 'Alice', label: 'Alice', kind: 'participant' },
          { id: 'Bob', label: 'Bob', kind: 'participant' },
        ],
      };
    }
    if (next.actors.length === 1) {
      next = {
        ...next,
        actors: [...next.actors, { id: 'Bob', label: 'Bob', kind: 'participant' }],
      };
    }
    const from = next.actors[0].id;
    const to = next.actors[1].id;
    const id = nextSequenceEventId(next, 'm');
    updateSequence({
      ...next,
      events: [
        ...next.events,
        {
          kind: 'message',
          message: { id, from, to, text: 'New message', line: 'solid', arrow: 'arrow' },
        },
      ],
    });
    setSelection({ kind: 'message', id });
  };

  const addNote = () => {
    if (!valid) return;
    let next = model;
    if (next.actors.length === 0) {
      next = { ...next, actors: [{ id: 'Alice', label: 'Alice', kind: 'participant' }] };
    }
    const id = nextSequenceEventId(next, 'n');
    updateSequence({
      ...next,
      events: [
        ...next.events,
        {
          kind: 'note',
          note: { id, over: [next.actors[0].id], text: 'New note', placement: 'over' },
        },
      ],
    });
    setSelection({ kind: 'note', id });
  };

  const saveEditing = (value: string) => {
    if (!editing) return;
    if (editing.kind === 'actor') {
      updateSequence({
        ...model,
        actors: model.actors.map((actor) =>
          actor.id === editing.id ? { ...actor, label: value.trim() || actor.id } : actor,
        ),
      });
    } else if (editing.kind === 'message') {
      updateSequence({
        ...model,
        events: model.events.map((event) =>
          event.kind === 'message' && event.message.id === editing.id
            ? { ...event, message: { ...event.message, text: value.trim() } }
            : event,
        ),
      });
    } else {
      updateSequence({
        ...model,
        events: model.events.map((event) =>
          event.kind === 'note' && event.note.id === editing.id
            ? { ...event, note: { ...event.note, text: value.trim() } }
            : event,
        ),
      });
    }
    setEditing(null);
  };

  const openEditor = (
    kind: EditingSequence['kind'],
    id: string,
    value: string,
    position: { x: number; y: number },
  ) => {
    if (!valid) return;
    setSelection({ kind, id });
    setEditing({ kind, id, value, x: position.x, y: position.y });
  };

  const isSelected = (kind: string, id: string) =>
    selection?.kind === kind && selection.id === id;

  const lifelineBottom = sequence.height - 38;

  return (
    <div className="canvas-pane sequence-pane">
      <div className="sequence-scroll" ref={scrollRef} onClick={() => setSelection(null)}>
        <svg
          className="sequence-svg"
          width={Math.round(sequence.width * zoom)}
          height={Math.round(sequence.height * zoom)}
          viewBox={`0 0 ${sequence.width} ${sequence.height}`}
          role="img"
          aria-label="Sequence diagram canvas"
        >
          <defs>
            <marker
              id="seq-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 0 L 10 5 L 0 10 Z" fill={theme.edge} />
            </marker>
            <marker
              id="seq-open"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="10"
              markerHeight="10"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path
                d="M 0 0 L 10 5 L 0 10"
                fill="none"
                stroke={theme.edge}
                strokeWidth="1.4"
              />
            </marker>
            <marker
              id="seq-cross"
              viewBox="0 0 10 10"
              refX="5"
              refY="5"
              markerWidth="9"
              markerHeight="9"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path
                d="M 0 0 L 10 10 M 10 0 L 0 10"
                fill="none"
                stroke={theme.edge}
                strokeWidth="1.5"
              />
            </marker>
          </defs>

          {sequence.actors.map((actor) => {
            const lines = wrapLabel(actor.label, actor.width - 18);
            const selected = isSelected('actor', actor.id);
            const stroke = selected ? theme.selection : theme.nodeStroke;
            return (
              <g
                key={actor.id}
                className="sequence-actor"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelection({ kind: 'actor', id: actor.id });
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  openEditor('actor', actor.id, actor.label, {
                    x: event.clientX,
                    y: event.clientY,
                  });
                }}
              >
                <line
                  x1={actor.x + actor.width / 2}
                  y1={actor.y + actor.height + 8}
                  x2={actor.x + actor.width / 2}
                  y2={lifelineBottom}
                  stroke={selected ? theme.selection : theme.nodeStroke}
                  strokeWidth="1.1"
                  strokeDasharray="5 5"
                  opacity="0.8"
                />
                {actor.kind === 'participant' ? (
                  <>
                    <rect
                      x={actor.x}
                      y={actor.y}
                      width={actor.width}
                      height={actor.height}
                      rx={7}
                      fill={theme.nodeFill}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <text
                      x={actor.x + actor.width / 2}
                      y={actor.y + actor.height / 2 - ((lines.length - 1) * 16) / 2 + 5}
                      textAnchor="middle"
                      fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
                      fontSize="13"
                      fontWeight="500"
                      fill={theme.nodeText}
                      pointerEvents="none"
                    >
                      {lines.map((line, index) => (
                        <tspan
                          key={`${line}-${index}`}
                          x={actor.x + actor.width / 2}
                          y={
                            actor.y +
                            actor.height / 2 -
                            ((lines.length - 1) * 16) / 2 +
                            5 +
                            index * 16
                          }
                        >
                          {line}
                        </tspan>
                      ))}
                    </text>
                  </>
                ) : (
                  <>
                    <circle
                      cx={actor.x + actor.width / 2}
                      cy={actor.y + 8}
                      r="5.5"
                      fill={theme.nodeFill}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <line
                      x1={actor.x + actor.width / 2}
                      y1={actor.y + 13}
                      x2={actor.x + actor.width / 2}
                      y2={actor.y + 27}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <line
                      x1={actor.x + actor.width / 2 - 8}
                      y1={actor.y + 18}
                      x2={actor.x + actor.width / 2 + 8}
                      y2={actor.y + 18}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <line
                      x1={actor.x + actor.width / 2}
                      y1={actor.y + 27}
                      x2={actor.x + actor.width / 2 - 7}
                      y2={actor.y + 36}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <line
                      x1={actor.x + actor.width / 2}
                      y1={actor.y + 27}
                      x2={actor.x + actor.width / 2 + 7}
                      y2={actor.y + 36}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                    <text
                      x={actor.x + actor.width / 2}
                      y={actor.y + 50}
                      textAnchor="middle"
                      fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
                      fontSize="13"
                      fontWeight="500"
                      fill={theme.nodeText}
                      pointerEvents="none"
                    >
                      {lines.map((line, index) => (
                        <tspan
                          key={`${line}-${index}`}
                          x={actor.x + actor.width / 2}
                          y={actor.y + 50 + index * 16}
                        >
                          {line}
                        </tspan>
                      ))}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {sequence.messages.map((message) => {
            const selected = isSelected('message', message.id);
            const stroke = selected ? theme.selection : theme.edge;
            const markerId =
              message.arrow === 'none'
                ? undefined
                : message.arrow === 'cross'
                  ? 'seq-cross'
                  : message.arrow === 'open'
                    ? 'seq-open'
                    : 'seq-arrow';
            const labelWidth = Math.max(
              20,
              ...message.labelLines.map((line) => measureText(line, 11.5) + 14),
            );
            const labelBottom = message.labelY;
            const path = message.self
              ? `M ${message.sourceX},${message.y - 6} C ${message.sourceX + 84},${message.y - 42} ${message.sourceX + 84},${message.y + 42} ${message.sourceX + 8},${message.y + 6}`
              : `M ${message.sourceX},${message.y} L ${message.targetX},${message.y}`;
            return (
              <g
                key={message.id}
                className="sequence-message"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelection({ kind: 'message', id: message.id });
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  openEditor('message', message.id, message.text, {
                    x: event.clientX,
                    y: event.clientY,
                  });
                }}
              >
                <path
                  d={path}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={selected ? 2.1 : 1.5}
                  strokeDasharray={message.line === 'dotted' ? '5 5' : undefined}
                  markerEnd={markerId ? `url(#${markerId})` : undefined}
                />
                <rect
                  x={message.labelX - labelWidth / 2}
                  y={labelBottom - (message.labelLines.length - 1) * 16 - 13}
                  width={labelWidth}
                  height={message.labelLines.length * 16 + 4}
                  rx={5}
                  fill={selected ? theme.accentSoft : theme.edgeLabelBg}
                  opacity={0.94}
                />
                <text
                  x={message.labelX}
                  textAnchor="middle"
                  fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
                  fontSize="11.5"
                  fontWeight="550"
                  fill={selected ? theme.selection : theme.edgeLabelText}
                  pointerEvents="none"
                >
                  {message.labelLines.map((line, index) => (
                    <tspan
                      key={`${line}-${index}`}
                      x={message.labelX}
                      y={labelBottom - (message.labelLines.length - 1 - index) * 16}
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}

          {sequence.notes.map((note) => {
            const selected = isSelected('note', note.id);
            return (
              <g
                key={note.id}
                className="sequence-note"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelection({ kind: 'note', id: note.id });
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  openEditor('note', note.id, note.text, {
                    x: event.clientX,
                    y: event.clientY,
                  });
                }}
              >
                <rect
                  x={note.x}
                  y={note.y}
                  width={note.width}
                  height={note.height}
                  rx={6}
                  fill={theme.accentSoft}
                  stroke={selected ? theme.selection : theme.accent}
                  strokeWidth={selected ? 2 : 1.2}
                />
                <path
                  d={`M ${note.x + note.width - 14},${note.y} L ${note.x + note.width},${note.y + 14} L ${note.x + note.width - 14},${note.y + 14} Z`}
                  fill={theme.background}
                  opacity={0.55}
                />
                <text
                  x={note.x + 12}
                  fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
                  fontSize="11.5"
                  fill={theme.nodeText}
                  pointerEvents="none"
                >
                  {note.lines.map((line, index) => (
                    <tspan key={`${line}-${index}`} x={note.x + 12} y={note.y + 19 + index * 16}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="canvas-toolbar">
        <button
          type="button"
          className="canvas-tool"
          onClick={addParticipant}
          disabled={!valid}
          title="Add a participant"
        >
          <UserPlus size={15} />
          <span>Participant</span>
        </button>
        <button
          type="button"
          className="canvas-tool"
          onClick={addMessage}
          disabled={!valid}
          title="Add a message"
        >
          <MessageSquarePlus size={15} />
          <span>Message</span>
        </button>
        <button
          type="button"
          className="canvas-tool"
          onClick={addNote}
          disabled={!valid}
          title="Add a note"
        >
          <StickyNote size={15} />
          <span>Note</span>
        </button>
        <div className="canvas-toolbar-separator" />
        <button
          type="button"
          className="canvas-tool icon-only"
          onClick={() => setZoom((value) => Math.max(0.5, value - 0.1))}
          title="Zoom out"
        >
          <ZoomOut size={15} />
        </button>
        <button
          type="button"
          className="canvas-tool icon-only"
          onClick={() => setZoom((value) => Math.min(1.8, value + 0.1))}
          title="Zoom in"
        >
          <ZoomIn size={15} />
        </button>
        <button
          type="button"
          className="canvas-tool icon-only"
          onClick={fitSequence}
          title="Fit diagram"
        >
          <Maximize2 size={15} />
        </button>
      </div>

      {!valid && (
        <div className="canvas-banner" role="status">
          <span>
            <strong>Canvas paused</strong>
            <span>Fix the syntax errors to resume editing.</span>
          </span>
        </div>
      )}

      {valid && sequence.actors.length === 0 && (
        <div className="canvas-empty">
          <h2>Start a conversation</h2>
          <p>Add participants, then send messages between their lifelines.</p>
          <button type="button" className="button primary" onClick={addParticipant}>
            <UserPlus size={15} />
            Add participant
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
          onSave={saveEditing}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}
