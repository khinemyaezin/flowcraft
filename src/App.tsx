import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { CanvasPane } from '@/canvas/CanvasPane';
import { CodePane } from '@/features/editor/CodePane';
import { Inspector } from '@/features/inspector/Inspector';
import { DocumentSidebar } from '@/features/sidebar/DocumentSidebar';
import { StatusBar } from '@/features/status/StatusBar';
import { Toast } from '@/features/toast/Toast';
import { TopBar } from '@/features/topbar/TopBar';
import { DiagramProvider } from '@/features/diagram/DiagramProvider';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';

function LoadingScreen() {
  return (
    <div className="loading-screen">
      <div className="loading-mark">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" aria-hidden="true">
          <rect x="2.5" y="3.5" width="7" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <rect x="14.5" y="14.5" width="7" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M9.5 8.5h3a3 3 0 0 1 3 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="18" cy="6" r="2.2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
      <Loader2 size={18} className="spin" />
      <p>Opening your workspace…</p>
    </div>
  );
}

function ErrorScreen({ message }: { message: string }) {
  return (
    <div className="loading-screen">
      <div className="error-mark">
        <AlertTriangle size={26} />
      </div>
      <h1>Local storage is unavailable</h1>
      <p>{message}</p>
      <button type="button" className="button primary" onClick={() => window.location.reload()}>
        Try again
      </button>
    </div>
  );
}

export default function App() {
  const ready = useDocumentStore((state) => state.ready);
  const error = useDocumentStore((state) => state.error);
  const docId = useDocumentStore((state) => state.doc?.id);
  const docTitle = useDocumentStore((state) => state.doc?.title ?? '');
  const init = useDocumentStore((state) => state.init);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const newDocument = useDocumentStore((state) => state.newDocument);
  const duplicateDocument = useDocumentStore((state) => state.duplicateDocument);
  const flush = useDocumentStore((state) => state.flush);

  const theme = useUiStore((state) => state.theme);
  const mode = useUiStore((state) => state.mode);
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);
  const splitRatio = useUiStore((state) => state.splitRatio);
  const setSplitRatio = useUiStore((state) => state.setSplitRatio);
  const setSelection = useUiStore((state) => state.setSelection);
  const setInspectorOpen = useUiStore((state) => state.setInspectorOpen);
  const notify = useUiStore((state) => state.notify);

  const splitRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1112' : '#f6f7f5');
  }, [theme]);

  useEffect(() => {
    document.title = docTitle ? `${docTitle} — Flowcraft` : 'Flowcraft';
  }, [docTitle]);

  useEffect(() => {
    setSelection(null);
    setInspectorOpen(false);
  }, [docId, setInspectorOpen, setSelection]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      const inCodeEditor = Boolean(target?.closest('.cm-editor'));
      const inField = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === 's') {
        event.preventDefault();
        void flush().then(() => notify('Saved locally', 'success'));
        return;
      }

      if (mod && key === 'z') {
        if (inCodeEditor || inField) return;
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }

      if (mod && key === 'y') {
        if (inCodeEditor || inField) return;
        event.preventDefault();
        redo();
        return;
      }

      if (mod && event.altKey && key === 'n') {
        event.preventDefault();
        void newDocument();
        return;
      }

      if (mod && key === 'd' && !inCodeEditor && !inField && docId) {
        event.preventDefault();
        void duplicateDocument(docId).then(() => notify('Document duplicated', 'success'));
        return;
      }

      if (event.key === 'Escape' && !inField && !inCodeEditor) {
        setSelection(null);
        setInspectorOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    docId,
    duplicateDocument,
    flush,
    newDocument,
    notify,
    redo,
    setInspectorOpen,
    setSelection,
    undo,
  ]);

  useEffect(() => {
    const preserve = () => {
      void flush();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') preserve();
    };
    window.addEventListener('pagehide', preserve);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', preserve);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flush]);

  const startSplitDrag = (event: React.PointerEvent) => {
    event.preventDefault();
    setDragging(true);
    const handleMove = (moveEvent: PointerEvent) => {
      const rect = splitRef.current?.getBoundingClientRect();
      if (!rect) return;
      setSplitRatio(((moveEvent.clientX - rect.left) / rect.width) * 100);
    };
    const handleUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  if (!ready) return <LoadingScreen />;
  if (error && !docId) return <ErrorScreen message={error} />;

  return (
    <DiagramProvider>
      <div className={`app${sidebarOpen ? ' has-sidebar' : ''}${dragging ? ' is-resizing' : ''}`}>
        <TopBar />
        <div className="workspace">
          {sidebarOpen && <DocumentSidebar />}
          <main className="main-area">
            <div
              className={`pane-row${dragging ? ' dragging' : ''} mode-${mode}`}
              ref={splitRef}
            >
              {mode === 'code' && (
                <div className="single-pane">
                  <CodePane />
                </div>
              )}
              {mode === 'canvas' && (
                <div className="single-pane">
                  <CanvasPane />
                </div>
              )}
              {mode === 'split' && (
                <>
                  <div className="code-split" style={{ flexBasis: `${splitRatio}%` }}>
                    <CodePane />
                  </div>
                  <div
                    className={`split-divider${dragging ? ' active' : ''}`}
                    onPointerDown={startSplitDrag}
                    onDoubleClick={() => setSplitRatio(46)}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize editor and canvas"
                    aria-valuenow={Math.round(splitRatio)}
                    aria-valuemin={28}
                    aria-valuemax={72}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowLeft') setSplitRatio(splitRatio - 2);
                      if (event.key === 'ArrowRight') setSplitRatio(splitRatio + 2);
                    }}
                  >
                    <span className="split-divider-grip" aria-hidden="true" />
                  </div>
                  <div className="canvas-split">
                    <CanvasPane />
                  </div>
                </>
              )}
            </div>
            <StatusBar />
          </main>
        </div>
        <Inspector />
        <Toast />
      </div>
    </DiagramProvider>
  );
}
