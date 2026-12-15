import { Check, HardDrive, LayoutTemplate } from 'lucide-react';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { useDocumentStore } from '@/store/documentStore';

export function StatusBar() {
  const { parsed, graph } = useDiagram();
  const savedAt = useDocumentStore((state) => state.savedAt);
  const updatedAt = useDocumentStore((state) => state.doc?.updatedAt ?? 0);
  const autoLayout = useDocumentStore((state) => state.doc?.autoLayout ?? true);

  const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  const warnings = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'warning');
  const saving = updatedAt > (savedAt ?? 0);
  const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'ok';

  const sequence = graph.sequence;
  const firstCount =
    graph.kind === 'sequence'
      ? (sequence?.actors.length ?? 0)
      : graph.kind === 'state'
        ? graph.nodes.filter((node) => node.shape !== 'stateStart' && node.shape !== 'stateEnd')
            .length
        : graph.nodes.length;
  const secondCount =
    graph.kind === 'sequence'
      ? (sequence?.events.filter((event) => event.kind === 'message').length ?? 0)
      : graph.edges.length;
  const firstUnit =
    graph.kind === 'sequence'
      ? firstCount === 1
        ? 'participant'
        : 'participants'
      : graph.kind === 'class'
        ? firstCount === 1
          ? 'class'
          : 'classes'
        : graph.kind === 'state'
          ? firstCount === 1
            ? 'state'
            : 'states'
          : firstCount === 1
            ? 'node'
            : 'nodes';
  const secondUnit =
    graph.kind === 'sequence'
      ? secondCount === 1
        ? 'message'
        : 'messages'
      : graph.kind === 'class'
        ? secondCount === 1
          ? 'relation'
          : 'relations'
        : graph.kind === 'state'
          ? secondCount === 1
            ? 'transition'
            : 'transitions'
          : secondCount === 1
            ? 'edge'
            : 'edges';

  return (
    <footer className="statusbar">
      <div className="statusbar-left">
        <span className={`status-dot ${status}`} aria-hidden="true" />
        <span className="status-text">
          {errors.length > 0
            ? `${errors.length} syntax ${errors.length === 1 ? 'error' : 'errors'}`
            : 'Ready'}
        </span>
        <span className="status-divider" aria-hidden="true" />
        <span className="status-meta">
          {firstCount} {firstUnit}
          <span className="dot-separator">·</span>
          {secondCount} {secondUnit}
        </span>
        <span className="status-divider" aria-hidden="true" />
        <span className="status-chip">
          <LayoutTemplate size={12} />
          {graph.kind === 'sequence'
            ? 'Ordered layout'
            : autoLayout
              ? 'Auto layout'
              : 'Manual layout'}
        </span>
        {warnings.length > 0 && errors.length === 0 && (
          <>
            <span className="status-divider" aria-hidden="true" />
            <span className="status-warning">
              {warnings.length} warning{warnings.length > 1 ? 's' : ''}
            </span>
          </>
        )}
      </div>
      <div className="statusbar-right">
        <span className={`save-state${saving ? ' saving' : ''}`}>
          {saving ? <HardDrive size={12} /> : <Check size={12} />}
          {saving ? 'Saving…' : 'Saved locally'}
        </span>
        <span className="status-divider" aria-hidden="true" />
        <span className="status-version">Flowcraft v0.2</span>
      </div>
    </footer>
  );
}
