import { useEffect, useRef } from 'react';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  type CompletionSource,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  bracketMatching,
  indentOnInput,
} from '@codemirror/language';
import {
  lintGutter,
  lintKeymap,
  linter,
  type Diagnostic as CodeMirrorDiagnostic,
} from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import {
  Compartment,
  EditorState,
  Prec,
} from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
  rectangularSelection,
} from '@codemirror/view';
import { parseDiagram } from '@/core/parser';
import type { ThemeName } from '@/theme';
import {
  flowchartCompletions,
  flowchartHighlighting,
  flowchartLanguage,
} from './language';

interface CodeEditorProps {
  value: string;
  theme: ThemeName;
  onChange: (value: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}

function editorTheme(theme: ThemeName) {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'transparent',
        color: 'var(--text)',
        fontSize: '13.5px',
      },
      '.cm-scroller': {
        fontFamily: 'var(--font-mono)',
        lineHeight: '1.8',
        overflow: 'auto',
      },
      '.cm-content': {
        padding: '14px 0 60px',
        caretColor: 'var(--accent)',
      },
      '.cm-line': {
        padding: '0 20px 0 10px',
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: 'var(--text-faint)',
        border: 'none',
        paddingLeft: '10px',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        minWidth: '24px',
        padding: '0 8px 0 0',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: 'var(--text-secondary)',
      },
      '.cm-activeLine': {
        backgroundColor: 'var(--editor-active-line)',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
        {
          backgroundColor: 'var(--editor-selection)',
        },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'var(--accent)',
        borderLeftWidth: '2px',
      },
      '.cm-selectionMatch': {
        backgroundColor: 'var(--editor-match)',
      },
      '.cm-panels': {
        backgroundColor: 'var(--surface)',
        color: 'var(--text)',
      },
      '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
      '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
      '.cm-tooltip': {
        backgroundColor: 'var(--surface-elevated)',
        color: 'var(--text)',
        border: '1px solid var(--border-strong)',
        borderRadius: '10px',
        boxShadow: 'var(--shadow-lg)',
        overflow: 'hidden',
      },
      '.cm-tooltip-autocomplete > ul > li': {
        padding: '5px 10px',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'var(--accent-soft)',
        color: 'var(--text)',
      },
      '.cm-completionDetail': {
        color: 'var(--text-muted)',
        fontStyle: 'normal',
        marginLeft: '8px',
      },
      '.cm-completionIcon': { opacity: '0.55' },
      '.cm-searchMatch': {
        backgroundColor: 'var(--editor-match)',
        outline: '1px solid var(--accent-muted)',
      },
      '.cm-lintRange-error': {
        backgroundImage:
          'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'6\' height=\'3\'%3E%3Cpath d=\'M0 3 L2 0 L4 3 Z\' fill=\'%23f87171\'/%3E%3C/svg%3E")',
        backgroundRepeat: 'repeat-x',
        backgroundPosition: 'bottom',
      },
      '.cm-lintRange-warning': {
        backgroundImage:
          'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'6\' height=\'3\'%3E%3Cpath d=\'M0 3 L2 0 L4 3 Z\' fill=\'%23fbbf24\'/%3E%3C/svg%3E")',
        backgroundRepeat: 'repeat-x',
        backgroundPosition: 'bottom',
      },
      '.cm-diagnostic': {
        padding: '6px 10px',
        borderLeftWidth: '3px',
      },
      '.cm-diagnostic-error': { borderLeftColor: '#f87171' },
      '.cm-diagnostic-warning': { borderLeftColor: '#fbbf24' },
      '.cm-lint-marker-error': { content: '""' },
    },
    { dark: theme === 'dark' },
  );
}

function toCodeMirrorDiagnostics(view: EditorView): CodeMirrorDiagnostic[] {
  const state = view.state;
  const result = parseDiagram(state.doc.toString());
  const diagnostics: CodeMirrorDiagnostic[] = [];
  for (const diagnostic of result.diagnostics) {
    const lineNo = Math.min(Math.max(1, diagnostic.line), state.doc.lines);
    const line = state.doc.line(lineNo);
    const from = Math.min(line.to, line.from + Math.max(0, diagnostic.col - 1));
    const endCol = diagnostic.endCol ?? diagnostic.col + 1;
    const to = Math.min(line.to, Math.max(from + 1, line.from + endCol - 1));
    diagnostics.push({
      from,
      to: Math.min(to, state.doc.length),
      severity: diagnostic.severity,
      message: diagnostic.message,
      source: 'diagram',
    });
  }
  return diagnostics;
}

const completionSource: CompletionSource = flowchartCompletions;

export function CodeEditor({ value, theme, onChange, onUndo, onRedo }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onUndoRef = useRef(onUndo);
  const onRedoRef = useRef(onRedo);
  const themeCompartment = useRef(new Compartment());
  const applyingRef = useRef(false);

  valueRef.current = value;
  onChangeRef.current = onChange;
  onUndoRef.current = onUndo;
  onRedoRef.current = onRedo;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const undoKeys = Prec.highest(
      keymap.of([
        {
          key: 'Mod-z',
          run: () => {
            onUndoRef.current();
            return true;
          },
        },
        {
          key: 'Mod-Shift-z',
          run: () => {
            onRedoRef.current();
            return true;
          },
        },
        {
          key: 'Mod-y',
          run: () => {
            onRedoRef.current();
            return true;
          },
        },
      ]),
    );

    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        drawSelection(),
        dropCursor(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        EditorState.allowMultipleSelections.of(true),
        EditorView.lineWrapping,
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({
          override: [completionSource],
          activateOnTyping: true,
          maxRenderedOptions: 24,
        }),
        highlightSelectionMatches(),
        lintGutter(),
        linter(toCodeMirrorDiagnostics, { delay: 280 }),
        flowchartLanguage,
        flowchartHighlighting,
        placeholder('Write diagram code here…'),
        EditorView.contentAttributes.of({
          'aria-label': 'Diagram source code',
          spellcheck: 'false',
          autocapitalize: 'off',
          autocorrect: 'off',
        }),
        themeCompartment.current.of(editorTheme(theme)),
        undoKeys,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...completionKeymap,
          ...lintKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    requestAnimationFrame(() => view.requestMeasure());

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor instance is intentionally created once; later prop changes
    // are applied through refs or compartments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    applyingRef.current = true;
    try {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    } finally {
      applyingRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.current.reconfigure(editorTheme(theme)),
    });
  }, [theme]);

  return <div className="code-editor" ref={hostRef} />;
}
