import type { Diagnostic, ParseResult, SequenceActor, SequenceEvent } from './types';
import { decodeEntities, stripComment, unquote } from './syntax';

const MESSAGE_RE =
  /^(.+?)\s*(-->>|->>|--x|-x|--\)|-\)|-->|->)\s*(.+?)\s*:\s*(.*)$/;

const UNSUPPORTED_KEYWORDS =
  /^(autonumber|activate|deactivate|loop|alt|else|opt|par|and|critical|option|break|rect|end|create|destroy|box)\b/i;

function cleanName(value: string): string {
  const withoutActivation = value.trim().replace(/^[+-]+/, '').replace(/[+-]+$/, '');
  return unquote(withoutActivation);
}

function singleLine(value: string): string {
  return value.replace(/\r?\n/g, ' ').trim();
}

function parseParticipant(text: string): { kind: 'participant' | 'actor'; id: string; label: string } | null {
  const match = /^(participant|actor)\s+(.+)$/i.exec(text);
  if (!match) return null;
  const kind = match[1].toLowerCase() === 'actor' ? 'actor' : 'participant';
  const rest = match[2].trim();
  const alias = /^(.+?)\s+as\s+(.+)$/i.exec(rest);
  if (alias) {
    return {
      kind,
      id: cleanName(alias[1]),
      label: unquote(alias[2].trim()),
    };
  }
  return { kind, id: cleanName(rest), label: unquote(rest) };
}

export function parseSequenceDiagram(lines: string[]): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const actors: SequenceActor[] = [];
  const actorMap = new Map<string, SequenceActor>();
  const events: SequenceEvent[] = [];
  const warned = new Set<string>();
  let headerSeen = false;

  const addDiag = (
    message: string,
    line: number,
    col: number,
    severity: Diagnostic['severity'] = 'error',
  ) => diagnostics.push({ message, line, col, severity });

  const ensureActor = (rawName: string): string => {
    const id = cleanName(rawName);
    if (!id) return id;
    if (!actorMap.has(id)) {
      const actor: SequenceActor = { id, label: id, kind: 'participant' };
      actorMap.set(id, actor);
      actors.push(actor);
    }
    return id;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const text = stripComment(lines[i]);
    if (!text) continue;

    const header = /^sequenceDiagram\b/i.exec(text);
    if (header) {
      if (headerSeen) addDiag('Duplicate diagram header', lineNo, 1, 'warning');
      headerSeen = true;
      continue;
    }

    const participant = parseParticipant(text);
    if (participant) {
      if (actorMap.has(participant.id)) {
        const actor = actorMap.get(participant.id)!;
        actor.label = participant.label;
        actor.kind = participant.kind;
      } else {
        const actor: SequenceActor = {
          id: participant.id,
          label: participant.label,
          kind: participant.kind,
        };
        actorMap.set(actor.id, actor);
        actors.push(actor);
      }
      continue;
    }

    const note = /^note\s+(over|left of|right of)\s+([^:]+)\s*:\s*(.*)$/i.exec(text);
    if (note) {
      const targetText = note[2].trim();
      const over = targetText
        .split(',')
        .map((name) => ensureActor(name))
        .filter(Boolean);
      if (over.length === 0) {
        addDiag('Note needs at least one participant', lineNo, 1);
        continue;
      }
      events.push({
        kind: 'note',
        note: {
          id: `n_${events.length + 1}`,
          over,
          text: singleLine(decodeEntities(note[3].trim())),
          placement:
            note[1].toLowerCase() === 'left of'
              ? 'left'
              : note[1].toLowerCase() === 'right of'
                ? 'right'
                : 'over',
        },
      });
      continue;
    }

    if (UNSUPPORTED_KEYWORDS.test(text)) {
      const keyword = text.split(/\s+/)[0].toLowerCase();
      if (!warned.has(keyword)) {
        warned.add(keyword);
        addDiag(`"${keyword}" blocks are not supported yet.`, lineNo, 1, 'warning');
      }
      continue;
    }

    const message = MESSAGE_RE.exec(text);
    if (message) {
      const from = ensureActor(message[1]);
      const to = ensureActor(message[3]);
      const operator = message[2];
      const line = operator.startsWith('--') ? 'dotted' : 'solid';
      const arrow =
        operator.endsWith('x')
          ? 'cross'
          : operator.endsWith(')')
            ? 'open'
            : operator.endsWith('>>')
              ? 'arrow'
              : 'none';
      if (!from || !to) {
        addDiag('Message needs both a sender and a receiver', lineNo, 1);
        continue;
      }
      events.push({
        kind: 'message',
        message: {
          id: `m_${events.length + 1}`,
          from,
          to,
          text: singleLine(decodeEntities(message[4].trim())),
          line,
          arrow,
        },
      });
      continue;
    }

    addDiag(`Could not parse sequence diagram statement "${text}"`, lineNo, 1, 'warning');
  }

  if (!headerSeen) {
    addDiag('Missing diagram header — add "sequenceDiagram" at the top', 1, 1, 'warning');
  }

  return {
    graph: {
      kind: 'sequence',
      direction: 'TD',
      nodes: [],
      edges: [],
      subgraphs: [],
      classDefs: [],
      sequence: { actors, events },
    },
    diagnostics,
    valid: !diagnostics.some((diagnostic) => diagnostic.severity === 'error'),
  };
}
