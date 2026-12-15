import { CircleAlert, TriangleAlert } from 'lucide-react';
import { CodeEditor } from '@/editor/CodeEditor';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';

export function CodePane() {
  const text = useDocumentStore((state) => state.doc?.text ?? '');
  const setText = useDocumentStore((state) => state.setText);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const theme = useUiStore((state) => state.theme);
  const { parsed } = useDiagram();

  const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  const warnings = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'warning');
  const lines = text.split('\n').length;

  return (
    <section className="code-pane" aria-label="Flowchart source editor">
      <div className="pane-header">
        <div className="pane-header-title">
          <span>Source</span>
          <span className="badge">Mermaid</span>
        </div>
        <span className="pane-header-meta">{lines} lines</span>
      </div>
      <div className="code-editor-wrap">
        <CodeEditor
          value={text}
          theme={theme}
          onChange={setText}
          onUndo={undo}
          onRedo={redo}
        />
      </div>
      {(errors.length > 0 || warnings.length > 0) && (
        <div className={`diagnostics-bar${errors.length > 0 ? ' has-errors' : ' has-warnings'}`}>
          {errors.length > 0 ? <CircleAlert size={15} /> : <TriangleAlert size={15} />}
          <div className="diagnostics-content">
            {[...errors, ...warnings].slice(0, 2).map((diagnostic, index) => (
              <div className="diagnostic-line" key={`${diagnostic.line}-${index}`}>
                <span className="diagnostic-location">
                  Ln {diagnostic.line}:{diagnostic.col}
                </span>
                <span className="diagnostic-message">{diagnostic.message}</span>
              </div>
            ))}
            {errors.length + warnings.length > 2 && (
              <span className="diagnostic-more">
                +{errors.length + warnings.length - 2} more
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
