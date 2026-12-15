import { describe, expect, it } from 'vitest';
import { parseDiagram } from './parser';
import { serializeDiagram } from './serializer';

function rebuild(source: string) {
  const first = parseDiagram(source);
  expect(first.valid).toBe(true);
  const printed = serializeDiagram(first.graph);
  const second = parseDiagram(printed);
  expect(second.valid).toBe(true);
  return { first, printed, second };
}

describe('class diagrams', () => {
  it('parses classes, members and UML relationships', () => {
    const result = parseDiagram(`classDiagram
      direction LR
      class Animal {
        <<abstract>>
        +String name
        +int age
        +eat()
      }
      class Dog
      Animal <|-- Dog
      Owner "1" --> "*" Dog : owns
      Dog *-- Collar
      Team o-- Member
      Service ..> Repository
    `);

    expect(result.valid).toBe(true);
    expect(result.graph.kind).toBe('class');
    expect(result.graph.direction).toBe('LR');
    const animal = result.graph.nodes.find((node) => node.id === 'Animal')!;
    expect(animal.shape).toBe('class');
    expect(animal.members).toEqual([
      '<<abstract>>',
      '+String name',
      '+int age',
      '+eat()',
    ]);

    const inheritance = result.graph.edges.find((edge) => edge.source === 'Animal')!;
    expect(inheritance.relation).toBe('<|--');
    expect(inheritance.startMarker).toBe('triangle');
    expect(inheritance.line).toBe('solid');

    const owns = result.graph.edges.find((edge) => edge.label === 'owns')!;
    expect(owns.source).toBe('Owner');
    expect(owns.target).toBe('Dog');
    expect(owns.sourceMultiplicity).toBe('1');
    expect(owns.targetMultiplicity).toBe('*');
    expect(owns.endMarker).toBe('arrow');

    expect(result.graph.edges.find((edge) => edge.source === 'Dog')?.startMarker).toBe('diamond');
    expect(result.graph.edges.find((edge) => edge.source === 'Team')?.startMarker).toBe(
      'diamondOpen',
    );
    expect(result.graph.edges.find((edge) => edge.source === 'Service')?.line).toBe('dotted');
  });

  it('round-trips class diagrams including multiplicities', () => {
    const { first, second } = rebuild(`classDiagram
      class Order {
        +String id
        +total()
      }
      class LineItem
      Order "1" *-- "many" LineItem : contains
      Order --> Customer
    `);

    expect(second.graph.kind).toBe('class');
    expect(second.graph.nodes.map((node) => node.id)).toEqual(
      first.graph.nodes.map((node) => node.id),
    );
    const relation = second.graph.edges.find((edge) => edge.label === 'contains')!;
    expect(relation.sourceMultiplicity).toBe('1');
    expect(relation.targetMultiplicity).toBe('many');
    expect(relation.relation).toBe('*--');
  });

  it('parses colon-style members and class labels', () => {
    const result = parseDiagram(`classDiagram
      class Payment["Payment method"] {
        +amount: Decimal
      }
      Payment : +process()
    `);
    expect(result.valid).toBe(true);
    const payment = result.graph.nodes.find((node) => node.id === 'Payment')!;
    expect(payment.label).toBe('Payment method');
    expect(payment.members).toEqual(['+amount: Decimal', '+process()']);
  });

  it('round-trips class labels without spaces in the id', () => {
    const { first, second } = rebuild(`classDiagram
      class N4["Person"] {
        +name
      }
      class Empty["Standalone"]
    `);
    expect(first.graph.nodes.find((node) => node.id === 'N4')?.label).toBe('Person');
    expect(first.graph.nodes.find((node) => node.id === 'Empty')?.label).toBe('Standalone');
    expect(second.graph.nodes.find((node) => node.id === 'N4')).toMatchObject({
      label: 'Person',
      members: ['+name'],
    });
    expect(second.graph.nodes.find((node) => node.id === 'Empty')?.label).toBe('Standalone');
  });
});

describe('state diagrams', () => {
  it('parses initial and final pseudo-states and composite states', () => {
    const result = parseDiagram(`stateDiagram-v2
      [*] --> Idle
      Idle --> Active : start
      state Active {
        Running
        Paused
        Running --> Paused : pause
      }
      Active --> [*] : stop
    `);

    expect(result.valid).toBe(true);
    expect(result.graph.kind).toBe('state');
    const idle = result.graph.nodes.find((node) => node.id === 'Idle')!;
    expect(idle.shape).toBe('round');
    expect(result.graph.nodes.find((node) => node.id === '__start__')?.shape).toBe('stateStart');
    expect(result.graph.nodes.find((node) => node.id === '__end__')?.shape).toBe('stateEnd');
    expect(result.graph.subgraphs.map((subgraph) => subgraph.id)).toEqual(['Active']);
    expect(result.graph.nodes.find((node) => node.id === 'Running')?.parent).toBe('Active');
    expect(result.graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      '__start__->Idle',
      'Idle->Active',
      'Running->Paused',
      'Active->__end__',
    ]);
  });

  it('round-trips composite states and transitions', () => {
    const { first, second } = rebuild(`stateDiagram-v2
      direction LR
      state "Not ready" as Draft
      state Active {
        Running
        Paused
        state Deep {
          Blocked
        }
      }
      [*] --> Draft
      Draft --> Active : submit
      Active --> [*]
    `);

    expect(second.graph.kind).toBe('state');
    expect(second.graph.direction).toBe('LR');
    expect(second.graph.subgraphs.map((subgraph) => subgraph.id).sort()).toEqual(
      first.graph.subgraphs.map((subgraph) => subgraph.id).sort(),
    );
    expect(
      second.graph.subgraphs.find((subgraph) => subgraph.id === 'Deep')?.parent,
    ).toBe('Active');
    expect(second.graph.nodes.find((node) => node.id === 'Blocked')?.parent).toBe('Deep');
    expect(second.graph.edges.map((edge) => edge.source)).toContain('__start__');
  });
});

describe('sequence diagrams', () => {
  it('parses participants, actors, messages and notes', () => {
    const result = parseDiagram(`sequenceDiagram
      participant Alice
      actor Bob
      Alice->>+Bob: Hello Bob
      Bob-->>-Alice: Hi Alice
      Alice-xBob: Timeout
      Note over Alice,Bob: Shared greeting
      Note right of Alice: Remember this
    `);

    expect(result.valid).toBe(true);
    expect(result.graph.kind).toBe('sequence');
    expect(result.graph.sequence?.actors.map((actor) => `${actor.id}:${actor.kind}`)).toEqual([
      'Alice:participant',
      'Bob:actor',
    ]);
    expect(result.graph.sequence?.events).toHaveLength(5);
    const messages = result.graph.sequence!.events.filter(
      (event) => event.kind === 'message',
    );
    expect(messages.map((event) => (event.kind === 'message' ? event.message.line : ''))).toEqual([
      'solid',
      'dotted',
      'solid',
    ]);
    expect(
      messages.map((event) => (event.kind === 'message' ? event.message.arrow : '')),
    ).toEqual(['arrow', 'arrow', 'cross']);

    const notes = result.graph.sequence!.events.filter((event) => event.kind === 'note');
    expect(notes.map((event) => (event.kind === 'note' ? event.note.placement : ''))).toEqual([
      'over',
      'right',
    ]);
  });

  it('serializes an equivalent sequence model', () => {
    const source = `sequenceDiagram
      participant Alice
      participant Bob
      Alice->>Bob: Hello
      Bob-->>Alice: Hi
      Note over Alice,Bob: Both here
    `;
    const first = parseDiagram(source);
    const second = parseDiagram(serializeDiagram(first.graph));
    expect(second.graph.sequence).toEqual(first.graph.sequence);
  });

  it('preserves every supported arrow operator and activation markers', () => {
    const source = `sequenceDiagram
      participant Alice
      participant Bob
      Alice->Bob: Plain
      Alice-->Bob: Plain dotted
      Alice->>+Bob: Filled
      Bob-->>-Alice: Filled dotted
      Alice-)Bob: Async
      Alice--)Bob: Async dotted
      Alice-xBob: Cross
      Alice--xBob: Cross dotted
    `;
    const first = parseDiagram(source);
    expect(first.valid).toBe(true);
    const printed = serializeDiagram(first.graph);
    const second = parseDiagram(printed);
    expect(second.graph.sequence?.actors.map((actor) => actor.id)).toEqual(['Alice', 'Bob']);
    expect(
      second.graph.sequence?.events.map((event) =>
        event.kind === 'message'
          ? `${event.message.line}:${event.message.arrow}`
          : 'note',
      ),
    ).toEqual([
      'solid:none',
      'dotted:none',
      'solid:arrow',
      'dotted:arrow',
      'solid:open',
      'dotted:open',
      'solid:cross',
      'dotted:cross',
    ]);
    expect(printed).toContain('Alice-)Bob: Async');
    expect(printed).toContain('Alice--)Bob: Async dotted');
    expect(printed).toContain('Alice->Bob: Plain');
    expect(printed).toContain('Alice-->Bob: Plain dotted');
  });

});

describe('subgraph endpoints', () => {
  it('allows relationships to a subgraph and keeps the group as the endpoint', () => {
    const result = parseDiagram(`flowchart LR
      A[Start] --> group
      subgraph group [Group]
        B[Inside]
      end
      group --> C[End]
    `);

    expect(result.valid).toBe(true);
    expect(result.graph.nodes.map((node) => node.id).sort()).toEqual(['A', 'B', 'C']);
    expect(result.graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      'A->group',
      'group->C',
    ]);
  });

  it('round-trips subgraph relationships', () => {
    const { second } = rebuild(`flowchart TD
      A --> group
      subgraph group [Group]
        B
        C
      end
      group --> D
    `);
    expect(second.graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      'A->group',
      'group->D',
    ]);
  });
});
