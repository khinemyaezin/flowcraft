import type { GraphModel, SequenceMessage } from '@/core/types';
import { measureText, wrapLabel } from './measure';

export interface SequenceActorLayout {
  id: string;
  label: string;
  kind: 'participant' | 'actor';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SequenceMessageLayout {
  id: string;
  from: string;
  to: string;
  text: string;
  line: 'solid' | 'dotted';
  arrow: SequenceMessage['arrow'];
  y: number;
  sourceX: number;
  targetX: number;
  labelX: number;
  labelY: number;
  labelLines: string[];
  self: boolean;
}

export interface SequenceNoteLayout {
  id: string;
  over: string[];
  text: string;
  placement: 'over' | 'left' | 'right';
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
}

export interface SequenceLayout {
  actors: SequenceActorLayout[];
  messages: SequenceMessageLayout[];
  notes: SequenceNoteLayout[];
  width: number;
  height: number;
  bounds: { x: number; y: number; width: number; height: number };
}

export function layoutSequence(graph: GraphModel): SequenceLayout {
  const sequence = graph.sequence ?? { actors: [], events: [] };
  const actorWidths = sequence.actors.map((actor) => {
    const lines = wrapLabel(actor.label, 170);
    return Math.max(104, ...lines.map((line) => measureText(line, 13) + 28));
  });
  const columnWidth = Math.max(150, ...actorWidths, 0);
  const columnGap = 84;
  const actorY = 24;
  const centers = new Map<string, number>();

  const actors: SequenceActorLayout[] = sequence.actors.map((actor, index) => {
    const lines = wrapLabel(actor.label, 170);
    const lineHeight = 16;
    const width = Math.max(104, ...lines.map((line) => measureText(line, 13) + 28));
    const height =
      actor.kind === 'actor' ? 38 + lines.length * lineHeight + 8 : lines.length * lineHeight + 20;
    const centerX = 64 + columnWidth / 2 + index * (columnWidth + columnGap);
    centers.set(actor.id, centerX);
    return {
      id: actor.id,
      label: actor.label,
      kind: actor.kind,
      x: centerX - width / 2,
      y: actorY,
      width,
      height,
    };
  });

  const actorById = new Map(actors.map((actor) => [actor.id, actor]));
  const lifelineTop = Math.max(actorY + 50, ...actors.map((actor) => actor.y + actor.height + 14));
  let cursorY = lifelineTop + 34;
  let minX = 0;
  let maxX = Math.max(320, columnWidth + 128);
  const messages: SequenceMessageLayout[] = [];
  const notes: SequenceNoteLayout[] = [];

  const centerOf = (id: string) => centers.get(id) ?? 0;

  for (const event of sequence.events) {
    if (event.kind === 'message') {
      const message = event.message;
      const sourceCenter = centerOf(message.from);
      const targetCenter = centerOf(message.to);
      const labelLines = wrapLabel(message.text || ' ', 250);
      const labelHeight = labelLines.length * 16;
      const rowHeight = Math.max(52, labelHeight + 36);
      const arrowY = cursorY + labelHeight + 12;
      const self = message.from === message.to;
      const sourceX = self ? sourceCenter + 10 : sourceCenter;
      const targetX = self ? sourceCenter + 62 : targetCenter;
      const labelX = self ? sourceCenter + 100 : (sourceCenter + targetCenter) / 2;
      const labelWidth = Math.max(...labelLines.map((line) => measureText(line, 11.5)));
      messages.push({
        id: message.id,
        from: message.from,
        to: message.to,
        text: message.text,
        line: message.line,
        arrow: message.arrow,
        y: arrowY,
        sourceX,
        targetX,
        labelX,
        labelY: arrowY - 9,
        labelLines,
        self,
      });
      minX = Math.min(minX, sourceX - labelWidth / 2, targetX - labelWidth / 2);
      maxX = Math.max(maxX, labelX + labelWidth / 2, sourceCenter + 40, targetCenter + 40);
      cursorY += rowHeight;
      continue;
    }

    const note = event.note;
    const lines = wrapLabel(note.text || ' ', 280);
    let width = Math.max(128, ...lines.map((line) => measureText(line, 11.5) + 24));
    const height = lines.length * 16 + 20;
    const centersForNote = note.over.map(centerOf).filter((value) => value > 0);
    let x = 0;
    if (centersForNote.length === 0) {
      x = 40;
    } else if (note.placement === 'left') {
      x = Math.min(...centersForNote) - 24 - width;
    } else if (note.placement === 'right') {
      x = Math.max(...centersForNote) + 24;
    } else if (centersForNote.length === 1) {
      x = centersForNote[0] - width / 2;
    } else {
      const left = Math.min(...centersForNote);
      const right = Math.max(...centersForNote);
      width = Math.max(width, right - left + 64);
      x = left - 32;
    }
    const y = cursorY;
    notes.push({
      id: note.id,
      over: note.over,
      text: note.text,
      placement: note.placement,
      x,
      y,
      width,
      height,
      lines,
    });
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + width);
    cursorY += height + 26;
  }

  const lifelineBottom = Math.max(lifelineTop + 60, cursorY + 24);
  const height = lifelineBottom + 38;
  const width = Math.max(maxX + 64, ...actors.map((actor) => actor.x + actor.width + 64));
  const bounds = { x: 0, y: 0, width: Math.max(320, width), height };

  return {
    actors,
    messages,
    notes,
    width: bounds.width,
    height: bounds.height,
    bounds,
  };
}
