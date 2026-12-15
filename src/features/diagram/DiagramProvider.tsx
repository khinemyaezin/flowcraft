import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { parseDiagram } from '@/core/parser';
import { EMPTY_GRAPH, type GraphModel, type ParseResult } from '@/core/types';
import { layoutDiagram, type LayoutResult } from '@/layout/layout';
import { useDocumentStore } from '@/store/documentStore';

interface DiagramContextValue {
  parsed: ParseResult;
  graph: GraphModel;
  layout: LayoutResult;
  valid: boolean;
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

export function DiagramProvider({ children }: { children: ReactNode }) {
  const docId = useDocumentStore((state) => state.doc?.id ?? '');
  const text = useDocumentStore((state) => state.doc?.text ?? '');
  const positions = useDocumentStore((state) => state.doc?.positions ?? {});
  const autoLayout = useDocumentStore((state) => state.doc?.autoLayout ?? true);

  const parsed = useMemo(() => parseDiagram(text), [text]);
  // While the source has errors, keep showing the last valid diagram from the
  // same document. The document check prevents one document's canvas leaking
  // into another document that is opened in an invalid state.
  const lastValid = useRef<{ docId: string; graph: GraphModel }>({
    docId,
    graph: parsed.graph,
  });
  // Keep the most recent diagram with content. If a user replaces the whole
  // source with invalid text, editors often emit an empty valid state in
  // between; without this guard the paused canvas would go blank.
  const hasContent =
    parsed.graph.kind === 'sequence'
      ? Boolean(parsed.graph.sequence?.actors.length)
      : parsed.graph.nodes.length > 0 || parsed.graph.subgraphs.length > 0;
  if (parsed.valid && hasContent) {
    lastValid.current = { docId, graph: parsed.graph };
  }
  const graph =
    parsed.valid
      ? parsed.graph
      : lastValid.current.docId === docId
        ? lastValid.current.graph
        : EMPTY_GRAPH;

  const layout = useMemo(
    () => layoutDiagram(graph, { pins: positions, autoLayout }),
    [graph, positions, autoLayout],
  );

  const value = useMemo(
    () => ({ parsed, graph, layout, valid: parsed.valid }),
    [parsed, graph, layout],
  );

  return <DiagramContext.Provider value={value}>{children}</DiagramContext.Provider>;
}

export function useDiagram(): DiagramContextValue {
  const context = useContext(DiagramContext);
  if (!context) {
    throw new Error('useDiagram must be used inside DiagramProvider');
  }
  return context;
}
