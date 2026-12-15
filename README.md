# Flowcraft

Flowcraft is a local-first diagram editor that keeps Mermaid-style text and an interactive canvas in sync. Write or paste a diagram, then drag nodes, connect handles, rename labels, and edit relationships visually — the source text updates as you work.

Flowcraft is an independent project. It implements a focused, Mermaid-compatible subset with its own parser, layout engine, and renderer; it does **not** embed the `mermaid` library.

## Highlights

- **Four diagram types** — flowcharts, class diagrams, state diagrams, and sequence diagrams.
- **Two-way editing** — the text DSL is the structural source of truth; canvas edits serialize back into it.
- **Movable subgraphs** — drag a subgraph to move its children, and use subgraph IDs as edge endpoints.
- **Auto and manual layout** — Dagre handles graph diagrams; dragging switches to manual positioning with collision-aware node placement.
- **Stable connector pins** — edges keep the node sides they were attached to when nodes move. Only endpoint rewiring or **Auto layout** re-picks sides.
- **Local-first persistence** — documents live in IndexedDB. No accounts, backend, or network calls.
- **Undo/redo** — one snapshot history covers typing, canvas edits, and layout changes.
- **Exports** — themed SVG, 2× PNG, and complete JSON documents.
- **Document library** — create, open, rename, duplicate, delete, import, and export documents.
- **Themes and view modes** — dark/light themes, plus Code, Split, and Canvas layouts.
- **Live diagnostics** — syntax errors are reported in the editor and status bar while the last valid diagram stays visible.

## Quick start

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open the URL printed by Vite (by default `http://localhost:5173`).

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and build the production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |

### Docker

The repository includes a multi-stage `Dockerfile` and an nginx configuration with SPA fallback and asset caching.

```bash
docker build -t flowcraft .
docker run --rm -p 8080:80 flowcraft
```

Then open `http://localhost:8080`.

## Using Flowcraft

1. Start from **Welcome to Flowcraft**, **Deploy pipeline**, or create a new diagram.
2. Edit the document name in the top bar, or hover a document in the sidebar and click the pencil to rename it inline.
3. Edit the source in the left pane. The canvas updates as the text becomes valid.
4. On the canvas:
   - Drag a node to reposition it. This switches the document to manual layout and keeps existing edges on their current connector sides.
   - Drag from a node or subgraph handle to another node to create an edge.
   - Select an edge, then drag either endpoint dot onto another node or subgraph to rewire it; the dragged end re-picks its side, while the other end stays pinned.
   - Double-click a node, edge label, subgraph title, participant, message, or note to edit it inline.
   - Labels accept `<br/>`, a literal `\n`, or Shift+Enter for line breaks; saved diagrams use `<br/>`.
   - Select an element to open the inspector and change labels, shapes, styles, relationships, arrow types, or placements.
   - Drag anywhere on a subgraph to move the group and its children together.
   - Drag a node onto a subgraph to add it to the group; drag it out to remove it.
   - Use **Auto layout** to clear manual positions and connector pins, then re-run Dagre.
   - Use **Fit diagram to view** to frame the whole diagram.
4. Use the **Export** menu for SVG, PNG, or JSON.
5. Use the document sidebar to switch, rename, duplicate, delete, or import documents.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl+Z` | Undo |
| `Cmd/Ctrl+Shift+Z` / `Cmd/Ctrl+Y` | Redo |
| `Delete` / `Backspace` | Delete the selected canvas element |
| `Escape` | Clear selection / close the inspector |
| `Cmd/Ctrl+S` | Flush the current document to IndexedDB |
| `Cmd/Ctrl+Alt+N` | New document |
| `Cmd/Ctrl+D` | Duplicate the current document |
| `Enter` | Save an inline label (when the inline editor is focused) |
| `Shift+Enter` | Insert a line break in an inline label |

## Supported syntax

Flowcraft deliberately supports a defined subset. Unsupported statements produce diagnostics instead of being silently misrendered.

### Flowcharts

```mermaid
flowchart LR
  Dev["Developer"] --> PR{"Review"}
  PR -->|Approved| Build["Build"]
  PR -->|Changes| Dev
  subgraph ci [CI pipeline]
    Build --> Test["Tests"]
    Test --> Scan["Security scan"]
  end
  Scan --> Prod[("Deploy")]
  Prod --> Monitor["Monitor"]
  Monitor -->|Issue| Rollback["Rollback"]
  Rollback --> Dev
  classDef accent fill:#0f766e,stroke:#0b5d56,color:#ffffff
  class Prod accent
```

Supported:

- Headers: `flowchart` and `graph`, with `TB`, `TD`, `BT`, `LR`, and `RL` directions.
- Node shapes: `id[text]`, `id(text)`, `id([text])`, `id[[text]]`, `id[(text)]`, `id((text))`, `id{text}`, `id{{text}}`, and `id[/text/]`.
- Edges: `-->`, `---`, `-.->`, `-.-`, `==>`, `===`, `<-->`, edge labels (`-->|label|` and `-- label -->`), chained edges, and `&` fan-out/fan-in.
- `subgraph title` … `end`, including nested subgraphs and edges that target a subgraph ID.
- `classDef` / `class` and per-node `style`.
- Comments (`%%`), quoted labels, `<br/>` or `\n` line breaks, and Mermaid entity escapes such as `#quot;`.

Subgraph IDs can be used as edge endpoints from the text or the canvas. In the canvas, subgraphs are addressed with an internal `sg:` prefix and serialize back to the plain ID.

### Class diagrams

```mermaid
classDiagram
  direction LR
  class Person {
    +String name
    +int age
    +greet()
  }
  class Employee["Employee"]
  Person <|-- Employee : extends
  Person "1" o-- "0..*" Team : member of
```

Supported:

- `class Name`, optional labels (`class Name["Label"]`), and member blocks.
- Relations: `-->`, `--`, `<|--`, `--|>`, `..>`, `..|>`, `*--`, `o--`, and reversed variants.
- UML markers for inheritance, composition, aggregation, and directed association.
- Relationship labels and endpoint multiplicities, e.g. `Person "1" --> "0..*" Team : owns`.
- `direction`, `classDef`, and `style`.

### State diagrams

```mermaid
stateDiagram-v2
  direction LR
  state "Not ready" as Draft
  state Active {
    Running
    Paused
    Running --> Paused : pause
  }
  [*] --> Draft
  Draft --> Active : submit
  Active --> [*] : finish
```

Supported:

- `stateDiagram` and `stateDiagram-v2` headers.
- State declarations, aliases (`state "Label" as Id`), and composite states with `{ … }`.
- `[*]` start/end pseudo-states.
- Labeled transitions (`-->`), `direction`, `classDef`, and `style`.

State notes and `end`-terminated composite blocks are not supported; use `}` to close a composite state.

### Sequence diagrams

```mermaid
sequenceDiagram
  participant A as Alice
  participant B as Bob
  A->>B: Request
  B-->>A: Response
  A-)B: Notify
  B--)A: Notify async
  Note over A,B: Shared note
```

Supported:

- `participant` and `actor`, with optional `as` aliases.
- Messages: `->`, `-->`, `->>`, `-->>`, `-x`, `--x`, `-)`, and `--)`.
- Notes: `Note over A,B: …`, `Note left of A: …`, and `Note right of A: …`.
- Message text and note text.
- Add participants, messages, and notes from the canvas toolbar.

Sequence diagrams use a dedicated ordered layout and SVG renderer rather than Dagre. Loops, alternatives, activation blocks, and other sequence fragments are not supported yet.

## Architecture

```
CodeMirror ──▶ parser ──▶ GraphModel ──▶ layout ──▶ React Flow / SVG
     ▲                         │
     └──── serializer ◀────────┘
```

- **Text is authoritative for structure.** Canvas mutations build an updated graph model and serialize the whole document. This is intentionally simpler and more robust than surgical text patching, and it guarantees that the text remains the source of truth.
- **Positions and connector sides are sidecar data.** `DiagramDocument.positions` stores manual canvas pins and `edgeHandles` stores the connector side each edge endpoint is attached to. Neither is serialized into the Mermaid text. Dragging a node captures the current sides and sets `autoLayout: false`; rewiring an edge updates only that edge’s pin. “Auto layout” clears both sidecars and re-enables Dagre.
- **Diagram kind dispatch.** `GraphModel.kind` selects the parser, layout, canvas, inspector, and export path. Sequence data lives in `graph.sequence`; graph diagrams share the node-link model.
- **Compound layout.** Subgraphs are Dagre clusters. Tiny anchor nodes are added inside clusters so edges to subgraph endpoints rank correctly. The layout result carries node rectangles and subgraph boxes used by the canvas and exporter.
- **Shared rendering.** Canvas nodes and the headless SVG exporter use the same shape geometry, styles, text measurement, and theme tokens.
- **One history.** CodeMirror's own history is disabled. `documentStore` keeps a 100-step snapshot history of `{ text, positions, autoLayout, edgeHandles }`, with immediate checkpoints for canvas actions and coalesced checkpoints for typing.
- **Persistence.** A small IndexedDB wrapper stores documents in the `flowcraft` database (`documents` store). Autosave is debounced by 350 ms; `Cmd/Ctrl+S` flushes immediately.

### Project layout

```
src/
├── core/          # types, flowchart/class/state/sequence parsers, serializer
├── layout/        # Dagre layout, sequence layout, measurement, edge routing
├── render/        # shared shape geometry, SVG export, sequence SVG export
├── canvas/        # React Flow canvas, sequence canvas, nodes, edges, inline editor
├── editor/        # CodeMirror language support and theme
├── features/      # top bar, sidebar, inspector, export, status, diagram provider
├── store/         # document and UI Zustand stores
├── persistence/   # IndexedDB access
├── styles/        # global CSS and themes
└── theme.ts       # shared diagram theme tokens
```

### Key dependencies

- React 19 + TypeScript + Vite
- `@xyflow/react` 13 for the interactive canvas
- `@dagrejs/dagre` 3 for graph layout
- CodeMirror 6 via `@uiw/react-codemirror`
- Zustand 5 for state
- `lucide-react` for icons

## Testing

```bash
npm test
```

The current suite covers parser dispatch, flowchart/class/state/sequence parsing and serialization round-trips, compound subgraph layout, connector-side pinning and stable drag behavior, label line breaks, document renaming, and SVG export. It runs 58 tests across 7 files. The app has also been smoke-tested in the browser for all four diagram types, subgraph dragging and connecting, connector pin stability through drags, reloads, rewires, undo/redo, and auto layout, inspector edits, inline label editing, manual-mode node placement, and SVG/PNG/JSON export.

## Persistence and resetting

Documents are stored only in the browser:

- Database: `flowcraft`
- Object store: `documents`
- Theme, view mode, sidebar, and split ratio: `localStorage` keys prefixed with `flowcraft.`

To reset the app, clear site data for the app origin in your browser, or run this in the browser console:

```js
indexedDB.deleteDatabase('flowcraft');
localStorage.clear();
location.reload();
```

The two starter documents are reseeded on the next load.

## Known limitations

- The Mermaid subset is intentionally limited; unsupported syntax shows a warning or error.
- Sequence diagrams do not yet support fragments (`loop`, `alt`, `opt`, `par`, etc.), activation, or autonumbering.
- State diagrams do not support notes.
- ER, Gantt, pie, mindmap, timeline, and other Mermaid diagram types are out of scope.
- SVG exports use the app's font stack; a bundled font may be needed for pixel-perfect portability.
- The production build emits a `MODULE_LEVEL_DIRECTIVE` warning from `react-compiler-runtime`; it does not affect the output.

## License

ISC (see `package.json`).
