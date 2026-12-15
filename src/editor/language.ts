import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
  type StreamParser,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { parseDiagram } from '@/core/parser';

const tokenizer: StreamParser<null> = {
  startState: () => null,
  token(stream) {
    if (stream.sol() && stream.match(/^\s*%%.*$/)) return 'comment';
    if (
      stream.match(
        /^\s*(?:flowchart|graph|classDiagram|stateDiagram(?:-v2)?|sequenceDiagram|subgraph|state|end)\b/i,
      )
    ) {
      return 'keyword';
    }
    if (
      stream.match(
        /^\s*(?:classDef|class|style|linkStyle|click|direction|accTitle|accDescr|participant|actor|note|autonumber|loop|alt|else|opt|par|and|critical|option|break|rect|activate|deactivate|create|destroy|box)\b/i,
      )
    ) {
      return 'typeName';
    }
    if (
      stream.match(
        /^\s*(?:<\|--|--\|>|<\|\.\.|\.\.\|>|\*--|--\*|o--|--o|<-->|<==>|<--|<\.\.|<\|\.\.|-->|---|-\.->|-\.-|==>|===|--o|--x|o--o|x--x|-->>|->>|--x|-x|--\)|-\)|-->|->)/,
      )
    ) {
      return 'operator';
    }
    if (stream.match(/^\s*\|[^|]*\|/)) return 'string';
    if (stream.match(/^\s*"[^"]*"/)) return 'string';
    if (stream.match(/^\s*[A-Za-z_][\w.-]*(?=\s*[\[\(\{])/)) return 'variableName';
    if (stream.match(/^\s*:::[A-Za-z0-9_,-]+/)) return 'typeName';
    if (stream.match(/^\s*[[\](){}]+/)) return 'bracket';
    if (stream.match(/^\s*#[0-9a-fA-F]{3,8}\b/)) return 'atom';
    if (stream.match(/^\s*[<>=.~-]+/)) return 'operator';
    if (stream.match(/^\s+/)) return null;
    stream.next();
    return null;
  },
};

export const flowchartLanguage = StreamLanguage.define(tokenizer);

export const flowchartHighlighting = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.keyword, color: 'var(--syntax-keyword)', fontWeight: '600' },
    { tag: tags.typeName, color: 'var(--syntax-type)' },
    { tag: tags.comment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
    { tag: tags.string, color: 'var(--syntax-string)' },
    { tag: tags.operator, color: 'var(--syntax-operator)' },
    { tag: tags.variableName, color: 'var(--syntax-node)' },
    { tag: tags.bracket, color: 'var(--syntax-bracket)' },
    { tag: tags.atom, color: 'var(--syntax-atom)' },
  ]),
);

const KEYWORDS = [
  'flowchart',
  'graph',
  'classDiagram',
  'stateDiagram-v2',
  'sequenceDiagram',
  'subgraph',
  'end',
  'classDef',
  'class',
  'style',
  'direction',
  'participant',
  'actor',
  'note',
  'TD',
  'TB',
  'BT',
  'LR',
  'RL',
];

const FLOWCHART_SNIPPETS: { label: string; detail: string; apply: string }[] = [
  { label: 'node', detail: 'Rectangle node', apply: 'A["Label"]' },
  { label: 'decision', detail: 'Diamond node', apply: 'B{"Decision?"}' },
  { label: 'round', detail: 'Rounded node', apply: 'C("Rounded")' },
  { label: 'stadium', detail: 'Stadium node', apply: 'D(["Start / end"])' },
  { label: 'database', detail: 'Cylinder node', apply: 'E[("Database")]' },
  { label: 'circle', detail: 'Circle node', apply: 'F(("Circle"))' },
  { label: 'hexagon', detail: 'Hexagon node', apply: 'G{{"Hexagon"}}' },
  {
    label: 'subgraph',
    detail: 'Subgraph block',
    apply: 'subgraph group [Title]\n  A --> B\nend',
  },
  { label: 'edge', detail: 'Arrow with label', apply: '-->|label|' },
  { label: 'dotted', detail: 'Dotted arrow', apply: '-.->' },
  { label: 'thick', detail: 'Thick arrow', apply: '==>' },
  {
    label: 'classDef',
    detail: 'Define a style class',
    apply: 'classDef accent fill:#0f766e,stroke:#0b5d56,color:#ffffff',
  },
];

const CLASS_SNIPPETS: { label: string; detail: string; apply: string }[] = [
  { label: 'class', detail: 'Class with members', apply: 'class Animal {\n  +String name\n  +eat()\n}' },
  { label: 'inheritance', detail: 'Inheritance', apply: 'Animal <|-- Dog' },
  { label: 'composition', detail: 'Composition', apply: 'Order *-- LineItem' },
  { label: 'aggregation', detail: 'Aggregation', apply: 'Team o-- Member' },
  { label: 'dependency', detail: 'Dependency', apply: 'Service ..> Repository' },
  { label: 'association', detail: 'Association with label', apply: 'Customer --> Order : places' },
];

const STATE_SNIPPETS: { label: string; detail: string; apply: string }[] = [
  { label: 'start', detail: 'Initial transition', apply: '[*] --> Idle' },
  { label: 'transition', detail: 'Labeled transition', apply: 'Idle --> Running : start' },
  { label: 'end', detail: 'Final transition', apply: 'Running --> [*]' },
  { label: 'state', detail: 'Named state', apply: 'state "Waiting for input" as Waiting' },
  { label: 'composite', detail: 'Composite state', apply: 'state Active {\n  Running\n  Paused\n}' },
];

const SEQUENCE_SNIPPETS: { label: string; detail: string; apply: string }[] = [
  { label: 'participant', detail: 'Participant', apply: 'participant Alice' },
  { label: 'actor', detail: 'Actor', apply: 'actor User' },
  { label: 'message', detail: 'Message', apply: 'Alice->>Bob: Hello' },
  { label: 'reply', detail: 'Dotted reply', apply: 'Bob-->>Alice: Hi' },
  { label: 'open', detail: 'Open arrow', apply: 'Alice-)Bob: Notify' },
  { label: 'note', detail: 'Note', apply: 'Note over Alice,Bob: Shared note' },
];

export function flowchartCompletions(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[A-Za-z_][\w.-]*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  const text = context.state.doc.toString();
  const parsed = parseDiagram(text);
  const ids = new Set(parsed.graph.nodes.map((node) => node.id));
  for (const actor of parsed.graph.sequence?.actors ?? []) ids.add(actor.id);
  const nodeOptions: Completion[] = [...ids]
    .filter((id) => id !== word.text)
    .map((id) => ({
      label: id,
      type: 'variable',
      detail: 'element',
      boost: 2,
    }));

  const keywordOptions: Completion[] = KEYWORDS.map((keyword) => ({
    label: keyword,
    type: 'keyword',
    boost: 1,
  }));

  const snippets =
    parsed.graph.kind === 'class'
      ? CLASS_SNIPPETS
      : parsed.graph.kind === 'state'
        ? STATE_SNIPPETS
        : parsed.graph.kind === 'sequence'
          ? SEQUENCE_SNIPPETS
          : FLOWCHART_SNIPPETS;

  const snippetOptions: Completion[] = snippets.map((snippet) => ({
    label: snippet.label,
    detail: snippet.detail,
    type: 'snippet',
    apply: snippet.apply,
    boost: -1,
  }));

  return {
    from: word.from,
    options: [...nodeOptions, ...keywordOptions, ...snippetOptions],
    validFor: /^[\w.-]*$/,
  };
}
