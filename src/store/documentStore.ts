import type {
  DiagramDocument,
  DocumentMeta,
  EdgeHandlePin,
  Point,
} from '@/core/types';
import { DEFAULT_TEXT } from '@/core/types';
import { create } from 'zustand';
import {
  getAllDocuments,
  getDocument,
  removeDocument,
  saveDocument,
} from '@/persistence/db';

export const STARTER_TEXTS: { title: string; text: string }[] = [
  {
    title: 'Welcome to Flowcraft',
    text: `flowchart TD
  A(["Start"]) --> B{"Is it working?"}
  B -->|Yes| C["Ship it 🚀"]
  B -->|No| D["Debug"]
  D --> E["Read the docs"]
  E --> B
  C --> F(["Celebrate"])
`,
  },
  {
    title: 'Deploy pipeline',
    text: `flowchart LR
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
`,
  },
];

type Snapshot = Pick<DiagramDocument, 'text' | 'positions' | 'autoLayout' | 'edgeHandles'>;
type CommitMode = 'typing' | 'force' | 'none';

interface DocumentState {
  ready: boolean;
  error: string | null;
  documents: DocumentMeta[];
  doc: DiagramDocument | null;
  past: Snapshot[];
  future: Snapshot[];
  lastHistoryAt: number;
  savedAt: number | null;

  init: () => Promise<void>;
  newDocument: (title?: string, text?: string) => Promise<void>;
  openDocument: (id: string) => Promise<void>;
  duplicateDocument: (id: string) => Promise<void>;
  renameDocument: (id: string, title: string) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
  importAsNew: (input: { title: string; text: string }) => Promise<void>;
  importDocument: (document: DiagramDocument) => Promise<void>;

  setTitle: (title: string) => void;
  setText: (text: string) => void;
  commit: (patch: Partial<Snapshot>, mode: CommitMode) => void;
  setPositions: (
    positions: Record<string, Point>,
    edgeHandles?: Record<string, EdgeHandlePin>,
  ) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;
  resetLayout: () => void;
  undo: () => void;
  redo: () => void;
  flush: () => Promise<void>;
  markSaved: (at: number) => void;
}

const HISTORY_LIMIT = 100;
const TYPE_GROUP_MS = 750;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDoc: DiagramDocument | null = null;
let initCalled = false;

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `doc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function now(): number {
  return Date.now();
}

function snapshot(doc: DiagramDocument): Snapshot {
  return {
    text: doc.text,
    positions: { ...doc.positions },
    autoLayout: doc.autoLayout,
    edgeHandles: doc.edgeHandles ? { ...doc.edgeHandles } : undefined,
  };
}

function toMeta(doc: DiagramDocument): DocumentMeta {
  return {
    id: doc.id,
    title: doc.title,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function upsertMeta(documents: DocumentMeta[], doc: DiagramDocument): DocumentMeta[] {
  const next = documents.filter((item) => item.id !== doc.id);
  next.unshift(toMeta(doc));
  return next.sort((a, b) => b.updatedAt - a.updatedAt);
}

function createDocument(title: string, text: string): DiagramDocument {
  const stamp = now();
  return {
    id: makeId(),
    title,
    text,
    positions: {},
    edgeHandles: {},
    autoLayout: true,
    version: 1,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function queueSave(doc: DiagramDocument, onSaved: (doc: DiagramDocument) => void): void {
  pendingDoc = doc;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const toSave = pendingDoc;
    pendingDoc = null;
    saveTimer = null;
    if (!toSave) return;
    try {
      await saveDocument(toSave);
      onSaved(toSave);
    } catch {
      // The UI surfaces persistence failures through the error banner.
    }
  }, 350);
}

async function flushSave(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const toSave = pendingDoc;
  pendingDoc = null;
  if (!toSave) return;
  try {
    await saveDocument(toSave);
  } catch {
    // ignore
  }
}

export const useDocumentStore = create<DocumentState>((set, get) => {
  const commitDoc = (next: DiagramDocument, state: Partial<DocumentState>) => {
    set({ ...state, doc: next });
    queueSave(next, (saved) => {
      set((current) => ({
        documents: upsertMeta(current.documents, saved),
        savedAt: Date.now(),
      }));
    });
  };

  const pushPast = (force: boolean): Snapshot[] => {
    const { doc, past, lastHistoryAt } = get();
    if (!doc) return past;
    const stamp = now();
    if (!force && stamp - lastHistoryAt < TYPE_GROUP_MS) return past;
    return [...past, snapshot(doc)].slice(-HISTORY_LIMIT);
  };

  return {
    ready: false,
    error: null,
    documents: [],
    doc: null,
    past: [],
    future: [],
    lastHistoryAt: 0,
    savedAt: null,

    init: async () => {
      if (initCalled) return;
      initCalled = true;
      try {
        let documents = await getAllDocuments();
        if (documents.length === 0) {
          for (const starter of STARTER_TEXTS) {
            const doc = createDocument(starter.title, starter.text);
            await saveDocument(doc);
            documents.push(doc);
          }
          documents = documents.sort((a, b) => b.updatedAt - a.updatedAt);
        }
        const current = documents[0];
        set({
          ready: true,
          documents: documents.map(toMeta),
          doc: current,
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: current.updatedAt,
        });
      } catch (error) {
        set({
          ready: true,
          error: error instanceof Error ? error.message : 'Unable to load local documents.',
        });
      }
    },

    newDocument: async (title = 'Untitled diagram', text) => {
      await flushSave();
      const doc = createDocument(
        title,
        text ?? 'flowchart TD\n  A["New idea"] --> B["Next step"]\n',
      );
      try {
        await saveDocument(doc);
        set((state) => ({
          doc,
          documents: upsertMeta(state.documents, doc),
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: doc.updatedAt,
          error: null,
        }));
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to create a document.' });
      }
    },

    openDocument: async (id) => {
      if (get().doc?.id === id) return;
      await flushSave();
      try {
        const doc = await getDocument(id);
        if (!doc) {
          set({ error: 'That document no longer exists.' });
          return;
        }
        set({
          doc,
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: doc.updatedAt,
        });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to open the document.' });
      }
    },

    duplicateDocument: async (id) => {
      await flushSave();
      try {
        const source = (get().doc?.id === id ? get().doc : undefined) ?? (await getDocument(id));
        if (!source) return;
        const stamp = now();
        const copy: DiagramDocument = {
          ...source,
          id: makeId(),
          title: `${source.title} copy`,
          createdAt: stamp,
          updatedAt: stamp,
          viewport: undefined,
        };
        await saveDocument(copy);
        set((state) => ({
          doc: copy,
          documents: upsertMeta(state.documents, copy),
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: stamp,
        }));
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to duplicate the document.' });
      }
    },

    renameDocument: async (id, title) => {
      const nextTitle = title.trim();
      if (!nextTitle) return;
      await flushSave();
      try {
        const current = get().doc;
        const source = current?.id === id ? current : await getDocument(id);
        if (!source || source.title === nextTitle) return;
        const next = { ...source, title: nextTitle, updatedAt: now() };
        if (current?.id === id) set({ doc: next });
        await saveDocument(next);
        set((state) => ({
          documents: upsertMeta(state.documents, next),
          ...(state.doc?.id === id ? { doc: next, savedAt: now() } : {}),
          error: null,
        }));
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to rename the document.' });
      }
    },

    deleteDocument: async (id) => {
      await flushSave();
      try {
        await removeDocument(id);
        const documents = (await getAllDocuments()).map(toMeta);
        if (get().doc?.id !== id) {
          set({ documents });
          return;
        }
        if (documents.length > 0) {
          const next = await getDocument(documents[0].id);
          set({
            documents,
            doc: next ?? null,
            past: [],
            future: [],
            lastHistoryAt: 0,
          });
        } else {
          const doc = createDocument('Untitled diagram', DEFAULT_TEXT);
          await saveDocument(doc);
          set({
            documents: [toMeta(doc)],
            doc,
            past: [],
            future: [],
            lastHistoryAt: 0,
            savedAt: doc.updatedAt,
          });
        }
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to delete the document.' });
      }
    },

    importAsNew: async ({ title, text }) => {
      await flushSave();
      const doc = createDocument(title, text);
      try {
        await saveDocument(doc);
        set((state) => ({
          doc,
          documents: upsertMeta(state.documents, doc),
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: doc.updatedAt,
          error: null,
        }));
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to import the document.' });
      }
    },

    importDocument: async (imported) => {
      await flushSave();
      const stamp = now();
      const doc: DiagramDocument = {
        ...imported,
        id: makeId(),
        title: imported.title || 'Imported diagram',
        createdAt: stamp,
        updatedAt: stamp,
        version: 1,
      };
      try {
        await saveDocument(doc);
        set((state) => ({
          doc,
          documents: upsertMeta(state.documents, doc),
          past: [],
          future: [],
          lastHistoryAt: 0,
          savedAt: stamp,
          error: null,
        }));
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Unable to import the document.' });
      }
    },

    setTitle: (title) => {
      const { doc } = get();
      if (!doc) return;
      const next = { ...doc, title, updatedAt: now() };
      commitDoc(next, {});
    },

    setText: (text) => {
      const { doc } = get();
      if (!doc || doc.text === text) return;
      const past = pushPast(false);
      const next = { ...doc, text, updatedAt: now() };
      commitDoc(next, {
        past,
        future: [],
        lastHistoryAt: now(),
      });
    },

    commit: (patch, mode) => {
      const { doc } = get();
      if (!doc) return;
      let past = get().past;
      if (mode !== 'none') {
        past = pushPast(mode === 'force');
      }
      const next: DiagramDocument = {
        ...doc,
        ...patch,
        positions: patch.positions ? { ...patch.positions } : doc.positions,
        edgeHandles: patch.edgeHandles ? { ...patch.edgeHandles } : doc.edgeHandles,
        updatedAt: now(),
      };
      commitDoc(next, {
        ...(mode !== 'none' ? { past, future: [], lastHistoryAt: now() } : {}),
      });
    },

    setPositions: (positions, edgeHandles) => {
      const { doc } = get();
      if (!doc) return;
      const past = pushPast(true);
      const next = {
        ...doc,
        positions: { ...positions },
        ...(edgeHandles ? { edgeHandles: { ...edgeHandles } } : {}),
        autoLayout: false,
        updatedAt: now(),
      };
      commitDoc(next, { past, future: [], lastHistoryAt: now() });
    },

    setViewport: (viewport) => {
      const { doc } = get();
      if (!doc) return;
      commitDoc({ ...doc, viewport }, {});
    },

    resetLayout: () => {
      const { doc } = get();
      if (!doc) return;
      const past = pushPast(true);
      commitDoc(
        { ...doc, positions: {}, edgeHandles: {}, autoLayout: true, updatedAt: now() },
        { past, future: [], lastHistoryAt: now() },
      );
    },

    undo: () => {
      const { doc, past, future } = get();
      if (!doc || past.length === 0) return;
      const previous = past[past.length - 1];
      const next: DiagramDocument = {
        ...doc,
        text: previous.text,
        positions: { ...previous.positions },
        edgeHandles: previous.edgeHandles ? { ...previous.edgeHandles } : undefined,
        autoLayout: previous.autoLayout,
        updatedAt: now(),
      };
      commitDoc(next, {
        past: past.slice(0, -1),
        future: [snapshot(doc), ...future].slice(0, HISTORY_LIMIT),
        lastHistoryAt: now(),
      });
    },

    redo: () => {
      const { doc, past, future } = get();
      if (!doc || future.length === 0) return;
      const nextSnapshot = future[0];
      const next: DiagramDocument = {
        ...doc,
        text: nextSnapshot.text,
        positions: { ...nextSnapshot.positions },
        edgeHandles: nextSnapshot.edgeHandles ? { ...nextSnapshot.edgeHandles } : undefined,
        autoLayout: nextSnapshot.autoLayout,
        updatedAt: now(),
      };
      commitDoc(next, {
        past: [...past, snapshot(doc)].slice(-HISTORY_LIMIT),
        future: future.slice(1),
        lastHistoryAt: now(),
      });
    },

    flush: async () => {
      const { doc } = get();
      await flushSave();
      if (!doc) return;
      set((current) => ({
        savedAt: Date.now(),
        documents: upsertMeta(current.documents, doc),
      }));
    },

    markSaved: (at) => set({ savedAt: at }),
  };
});
