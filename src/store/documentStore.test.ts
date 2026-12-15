import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagramDocument } from '@/core/types';

const stored = vi.hoisted(() => new Map<string, DiagramDocument>());

vi.mock('@/persistence/db', () => ({
  getAllDocuments: async () =>
    [...stored.values()].sort((a, b) => b.updatedAt - a.updatedAt),
  getDocument: async (id: string) => stored.get(id),
  saveDocument: async (document: DiagramDocument) => {
    stored.set(document.id, document);
  },
  removeDocument: async (id: string) => {
    stored.delete(id);
  },
}));

import { useDocumentStore } from './documentStore';

function makeDocument(id: string, title: string, updatedAt = 100): DiagramDocument {
  return {
    id,
    title,
    text: `flowchart TD\n  ${id}["${title}"]\n`,
    positions: {},
    autoLayout: true,
    version: 1,
    createdAt: updatedAt,
    updatedAt,
  };
}

function metaOf(document: DiagramDocument) {
  const { id, title, createdAt, updatedAt } = document;
  return { id, title, createdAt, updatedAt };
}

beforeEach(() => {
  stored.clear();
  useDocumentStore.setState({
    ready: true,
    error: null,
    documents: [],
    doc: null,
    past: [],
    future: [],
    lastHistoryAt: 0,
    savedAt: null,
  });
});

describe('document rename', () => {
  it('renames the open document and persists the change', async () => {
    const document = makeDocument('one', 'Old title');
    stored.set(document.id, document);
    useDocumentStore.setState({ doc: document, documents: [metaOf(document)] });

    await useDocumentStore.getState().renameDocument('one', '  New title  ');

    const state = useDocumentStore.getState();
    expect(state.doc?.title).toBe('New title');
    expect(state.doc?.text).toBe(document.text);
    expect(state.documents[0].title).toBe('New title');
    expect(stored.get('one')?.title).toBe('New title');
  });

  it('renames a document that is not currently open', async () => {
    const active = makeDocument('active', 'Active');
    const other = makeDocument('other', 'Other', 50);
    stored.set(active.id, active);
    stored.set(other.id, other);
    useDocumentStore.setState({ doc: active, documents: [metaOf(active), metaOf(other)] });

    await useDocumentStore.getState().renameDocument('other', 'Renamed other');

    const state = useDocumentStore.getState();
    expect(state.doc?.id).toBe('active');
    expect(state.doc?.title).toBe('Active');
    expect(state.documents.find((item) => item.id === 'other')?.title).toBe('Renamed other');
    expect(stored.get('other')?.title).toBe('Renamed other');
    expect(stored.get('active')?.title).toBe('Active');
  });

  it('ignores empty names', async () => {
    const document = makeDocument('one', 'Keep me');
    stored.set(document.id, document);
    useDocumentStore.setState({ doc: document, documents: [metaOf(document)] });

    await useDocumentStore.getState().renameDocument('one', '   ');

    expect(useDocumentStore.getState().doc?.title).toBe('Keep me');
    expect(stored.get('one')?.title).toBe('Keep me');
  });

  it('keeps connector pins through manual moves and clears them on auto layout', () => {
    const document = makeDocument('one', 'One');
    const pin = {
      e_1: {
        source: 'A',
        target: 'B',
        sourceSide: 'top' as const,
        targetSide: 'bottom' as const,
      },
    };
    useDocumentStore.setState({
      doc: { ...document, edgeHandles: pin },
      documents: [metaOf(document)],
    });

    useDocumentStore.getState().setPositions({ A: { x: 30, y: 40 } });
    expect(useDocumentStore.getState().doc?.edgeHandles).toEqual(pin);
    expect(useDocumentStore.getState().doc?.autoLayout).toBe(false);

    useDocumentStore.getState().resetLayout();
    expect(useDocumentStore.getState().doc?.edgeHandles).toEqual({});
    expect(useDocumentStore.getState().doc?.autoLayout).toBe(true);

    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().doc?.edgeHandles).toEqual(pin);
  });

  it('captures connector pins when a manual position is committed', () => {
    const document = makeDocument('one', 'One');
    stored.set(document.id, document);
    useDocumentStore.setState({ doc: document, documents: [metaOf(document)] });
    const pin = {
      e_1: {
        source: 'A',
        target: 'B',
        sourceSide: 'right' as const,
        targetSide: 'left' as const,
      },
    };

    useDocumentStore.getState().setPositions({ A: { x: 10, y: 20 } }, pin);

    expect(useDocumentStore.getState().doc?.edgeHandles).toEqual(pin);
    expect(useDocumentStore.getState().doc?.autoLayout).toBe(false);

    useDocumentStore.getState().undo();

    expect(useDocumentStore.getState().doc?.edgeHandles).toBeUndefined();
    expect(useDocumentStore.getState().doc?.autoLayout).toBe(true);
  });
});
