import { create } from 'zustand';
import type { ThemeName } from '@/theme';

export type ViewMode = 'code' | 'split' | 'canvas';
export type Selection =
  | { kind: 'node' | 'edge' | 'subgraph' | 'actor' | 'message' | 'note'; id: string }
  | null;
export type ToastTone = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // localStorage may be unavailable in private contexts.
  }
}

const initialTheme: ThemeName = (() => {
  const saved = stored('flowcraft.theme');
  if (saved === 'light' || saved === 'dark') return saved;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
})();
const initialMode = (() => {
  const value = stored('flowcraft.viewMode');
  return value === 'code' || value === 'canvas' || value === 'split' ? value : 'split';
})();
const initialSidebar = stored('flowcraft.sidebar') !== 'closed';
const initialSplit = (() => {
  const value = Number.parseFloat(stored('flowcraft.split') ?? '');
  return Number.isFinite(value) ? Math.min(72, Math.max(28, value)) : 46;
})();

interface UiState {
  theme: ThemeName;
  mode: ViewMode;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  selection: Selection;
  splitRatio: number;
  toast: Toast | null;
  minimapOpen: boolean;

  setTheme: (theme: ThemeName) => void;
  toggleTheme: () => void;
  setMode: (mode: ViewMode) => void;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  setSelection: (selection: Selection) => void;
  setInspectorOpen: (open: boolean) => void;
  setSplitRatio: (ratio: number) => void;
  notify: (message: string, tone?: ToastTone) => void;
  dismissToast: () => void;
  toggleMinimap: () => void;
}

let toastCounter = 0;

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialTheme,
  mode: initialMode,
  sidebarOpen: initialSidebar,
  inspectorOpen: false,
  selection: null,
  splitRatio: initialSplit,
  toast: null,
  minimapOpen: false,

  setTheme: (theme) => {
    store('flowcraft.theme', theme);
    set({ theme });
  },
  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    store('flowcraft.theme', theme);
    set({ theme });
  },
  setMode: (mode) => {
    store('flowcraft.viewMode', mode);
    set({ mode });
  },
  toggleSidebar: () => {
    const sidebarOpen = !get().sidebarOpen;
    store('flowcraft.sidebar', sidebarOpen ? 'open' : 'closed');
    set({ sidebarOpen });
  },
  closeSidebar: () => {
    store('flowcraft.sidebar', 'closed');
    set({ sidebarOpen: false });
  },
  setSelection: (selection) =>
    set({ selection, inspectorOpen: selection !== null ? true : get().inspectorOpen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setSplitRatio: (ratio) => {
    const clamped = Math.min(72, Math.max(28, ratio));
    store('flowcraft.split', String(clamped));
    set({ splitRatio: clamped });
  },
  notify: (message, tone = 'info') => {
    toastCounter += 1;
    set({ toast: { id: toastCounter, message, tone } });
  },
  dismissToast: () => set({ toast: null }),
  toggleMinimap: () => set({ minimapOpen: !get().minimapOpen }),
}));
