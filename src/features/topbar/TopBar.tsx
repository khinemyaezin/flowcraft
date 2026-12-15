import {
  Code2,
  Columns2,
  Moon,
  PanelLeft,
  Redo2,
  Shapes,
  Sun,
  Undo2,
} from 'lucide-react';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore, type ViewMode } from '@/store/uiStore';
import { ExportMenu } from '@/features/export/ExportMenu';

const MODES: { id: ViewMode; label: string; icon: typeof Code2 }[] = [
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'split', label: 'Split', icon: Columns2 },
  { id: 'canvas', label: 'Canvas', icon: Shapes },
];

export function TopBar() {
  const doc = useDocumentStore((state) => state.doc);
  const setTitle = useDocumentStore((state) => state.setTitle);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const canUndo = useDocumentStore((state) => state.past.length > 0);
  const canRedo = useDocumentStore((state) => state.future.length > 0);
  const mode = useUiStore((state) => state.mode);
  const setMode = useUiStore((state) => state.setMode);
  const theme = useUiStore((state) => state.theme);
  const toggleTheme = useUiStore((state) => state.toggleTheme);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className={`icon-button sidebar-toggle${sidebarOpen ? ' active' : ''}`}
          onClick={toggleSidebar}
          title="Toggle documents"
          aria-label="Toggle documents"
          aria-pressed={sidebarOpen}
        >
          <PanelLeft size={17} />
        </button>
        <div className="brand" aria-label="Flowcraft">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="23" height="23" fill="none">
              <rect x="2.5" y="3.5" width="7" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" />
              <rect x="14.5" y="14.5" width="7" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" />
              <path d="M9.5 8.5h3a3 3 0 0 1 3 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="18" cy="6" r="2.2" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </span>
          <span className="brand-name">Flowcraft</span>
        </div>
        <div className="topbar-divider" aria-hidden="true" />
        <input
          className="doc-title-input"
          value={doc?.title ?? ''}
          onChange={(event) => setTitle(event.target.value)}
          aria-label="Document title"
          spellCheck={false}
        />
      </div>

      <div className="mode-switch" role="group" aria-label="View mode">
        {MODES.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={mode === item.id ? 'active' : ''}
              onClick={() => setMode(item.id)}
              aria-pressed={mode === item.id}
              title={`${item.label} view`}
            >
              <Icon size={14} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="topbar-right">
        <div className="button-group">
          <button
            type="button"
            className="icon-button"
            onClick={undo}
            disabled={!canUndo}
            title="Undo (⌘Z)"
            aria-label="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={redo}
            disabled={!canRedo}
            title="Redo (⇧⌘Z)"
            aria-label="Redo"
          >
            <Redo2 size={16} />
          </button>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <ExportMenu />
      </div>
    </header>
  );
}
