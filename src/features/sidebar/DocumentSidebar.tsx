import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  FileUp,
  HardDrive,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';
import type {
  ConnectorSide,
  DiagramDocument,
  EdgeHandlePin,
  Point,
} from '@/core/types';

function friendlyTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return 'just now';
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function normalizeEdgeHandles(value: unknown): Record<string, EdgeHandlePin> {
  const handles: Record<string, EdgeHandlePin> = {};
  if (!value || typeof value !== 'object') return handles;
  const sides = new Set<ConnectorSide>(['top', 'right', 'bottom', 'left']);
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const pin = raw as Record<string, unknown>;
    if (typeof pin.source !== 'string' || typeof pin.target !== 'string') continue;
    if (!sides.has(pin.sourceSide as ConnectorSide)) continue;
    if (!sides.has(pin.targetSide as ConnectorSide)) continue;
    handles[id] = {
      source: pin.source,
      target: pin.target,
      sourceSide: pin.sourceSide as ConnectorSide,
      targetSide: pin.targetSide as ConnectorSide,
    };
  }
  return handles;
}

function normalizeImportedDocument(value: unknown): DiagramDocument | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.title !== 'string' || typeof candidate.text !== 'string') return null;

  const positions: Record<string, Point> = {};
  if (candidate.positions && typeof candidate.positions === 'object') {
    for (const [id, point] of Object.entries(candidate.positions as Record<string, unknown>)) {
      if (
        point &&
        typeof point === 'object' &&
        typeof (point as Point).x === 'number' &&
        typeof (point as Point).y === 'number'
      ) {
        positions[id] = { x: (point as Point).x, y: (point as Point).y };
      }
    }
  }

  let viewport: DiagramDocument['viewport'];
  if (candidate.viewport && typeof candidate.viewport === 'object') {
    const vp = candidate.viewport as Record<string, unknown>;
    if (
      typeof vp.x === 'number' &&
      typeof vp.y === 'number' &&
      typeof vp.zoom === 'number'
    ) {
      viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    }
  }

  const stamp = Date.now();
  return {
    id: 'imported',
    title: candidate.title,
    text: candidate.text,
    positions,
    edgeHandles: normalizeEdgeHandles(candidate.edgeHandles),
    viewport,
    autoLayout: typeof candidate.autoLayout === 'boolean' ? candidate.autoLayout : true,
    version: 1,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export function DocumentSidebar() {
  const documents = useDocumentStore((state) => state.documents);
  const currentId = useDocumentStore((state) => state.doc?.id);
  const openDocument = useDocumentStore((state) => state.openDocument);
  const newDocument = useDocumentStore((state) => state.newDocument);
  const duplicateDocument = useDocumentStore((state) => state.duplicateDocument);
  const renameDocument = useDocumentStore((state) => state.renameDocument);
  const deleteDocument = useDocumentStore((state) => state.deleteDocument);
  const importAsNew = useDocumentStore((state) => state.importAsNew);
  const importDocument = useDocumentStore((state) => state.importDocument);
  const closeSidebar = useUiStore((state) => state.closeSidebar);
  const notify = useUiStore((state) => state.notify);

  const fileRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renamingIdRef = useRef<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    if (!renamingId) return;
    const input = renameInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [renamingId]);

  const handleOpen = async (id: string) => {
    await openDocument(id);
    if (window.innerWidth < 940) closeSidebar();
  };

  const handleNew = async () => {
    await newDocument();
    if (window.innerWidth < 940) closeSidebar();
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    await deleteDocument(id);
    notify('Document deleted', 'info');
  };

  const startRename = (document: Pick<DiagramDocument, 'id' | 'title'>) => {
    renamingIdRef.current = document.id;
    setRenamingId(document.id);
    setRenameValue(document.title);
  };

  const finishRename = async (commit: boolean) => {
    const id = renamingIdRef.current;
    if (!id) return;
    renamingIdRef.current = null;
    setRenamingId(null);
    if (!commit) return;
    const title = renameValue.trim();
    if (!title) {
      notify('Document name cannot be empty', 'error');
      return;
    }
    const existing = documents.find((document) => document.id === id);
    if (title === existing?.title) return;
    await renameDocument(id, title);
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text) as unknown;
        const document = normalizeImportedDocument(parsed);
        if (!document) throw new Error('That JSON file is not a Flowcraft document.');
        await importDocument(document);
        notify('Document imported', 'success');
      } else {
        const title = file.name.replace(/\.[^.]+$/, '') || 'Imported diagram';
        await importAsNew({ title, text });
        notify('Flowchart imported', 'success');
      }
      if (window.innerWidth < 940) closeSidebar();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to import that file', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <aside className="sidebar" aria-label="Documents">
      <div className="sidebar-header">
        <div>
          <h2>Documents</h2>
          <p>{documents.length} saved locally</p>
        </div>
        <button
          type="button"
          className="icon-button sidebar-close"
          onClick={closeSidebar}
          title="Close sidebar"
          aria-label="Close sidebar"
        >
          <X size={15} />
        </button>
      </div>

      <button type="button" className="new-doc-button" onClick={handleNew}>
        <span className="new-doc-icon">
          <Plus size={16} />
        </span>
        <span>New diagram</span>
        <kbd>⌥⌘N</kbd>
      </button>

      <div className="doc-list">
        {documents.map((document) => {
          const renaming = renamingId === document.id;
          return (
            <div
              key={document.id}
              className={`doc-item${document.id === currentId ? ' active' : ''}`}
            >
              {renaming ? (
                <div className="doc-item-main doc-item-renaming">
                  <span className="doc-item-thumb" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="doc-item-text">
                    <input
                      ref={renameInputRef}
                      className="doc-item-rename-input"
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onBlur={() => void finishRename(true)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void finishRename(true);
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          void finishRename(false);
                        }
                      }}
                      aria-label={`Rename ${document.title}`}
                      spellCheck={false}
                    />
                    <span className="doc-item-time">{friendlyTime(document.updatedAt)}</span>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  className="doc-item-main"
                  onClick={() => handleOpen(document.id)}
                  aria-current={document.id === currentId}
                >
                  <span className="doc-item-thumb" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="doc-item-text">
                    <span className="doc-item-title">{document.title || 'Untitled diagram'}</span>
                    <span className="doc-item-time">{friendlyTime(document.updatedAt)}</span>
                  </span>
                </button>
              )}
              <div className="doc-item-actions">
                <button
                  type="button"
                  className="icon-button tiny"
                  title="Rename"
                  aria-label={`Rename ${document.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    startRename(document);
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title="Duplicate"
                  aria-label={`Duplicate ${document.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    void duplicateDocument(document.id);
                  }}
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  className="icon-button tiny danger"
                  title="Delete"
                  aria-label={`Delete ${document.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleDelete(document.id, document.title);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <input
          ref={fileRef}
          type="file"
          accept=".json,.mmd,.mermaid,.txt,text/plain,application/json"
          onChange={handleImport}
          hidden
        />
        <button
          type="button"
          className="sidebar-import"
          onClick={() => fileRef.current?.click()}
          disabled={importing}
        >
          <FileUp size={15} />
          <span>{importing ? 'Importing…' : 'Import diagram'}</span>
        </button>
        <div className="sidebar-storage">
          <HardDrive size={13} />
          <span>Stored in this browser</span>
        </div>
      </div>
    </aside>
  );
}
