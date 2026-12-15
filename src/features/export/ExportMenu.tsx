import { useEffect, useRef, useState } from 'react';
import {
  Braces,
  ChevronDown,
  Download,
  FileCode2,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import { useDiagram } from '@/features/diagram/DiagramProvider';
import { useDocumentStore } from '@/store/documentStore';
import { useUiStore } from '@/store/uiStore';
import { diagramThemes } from '@/theme';
import { diagramToSvg } from '@/render/exportSvg';
import { downloadBlob, slugify, svgToPngBlob } from '@/utils/download';

export function ExportMenu() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { graph, layout, valid } = useDiagram();
  const doc = useDocumentStore((state) => state.doc);
  const themeName = useUiStore((state) => state.theme);
  const notify = useUiStore((state) => state.notify);
  const theme = diagramThemes[themeName];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as globalThis.Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const baseName = slugify(doc?.title ?? 'diagram');

  const exportSvg = () => {
    try {
      const { svg } = diagramToSvg(graph, layout, {
        theme,
        background: false,
        title: doc?.title ?? 'Flowcraft diagram',
        edgeHandles: doc?.edgeHandles,
      });
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${baseName}.svg`);
      notify('SVG exported', 'success');
      setOpen(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'SVG export failed', 'error');
    }
  };

  const exportPng = async () => {
    setBusy(true);
    try {
      await document.fonts?.ready;
      const { svg, width, height } = diagramToSvg(graph, layout, {
        theme,
        background: true,
        title: doc?.title ?? 'Flowcraft diagram',
        edgeHandles: doc?.edgeHandles,
      });
      const blob = await svgToPngBlob(svg, width, height, 2);
      downloadBlob(blob, `${baseName}.png`);
      notify('PNG exported at 2×', 'success');
      setOpen(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'PNG export failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportJson = () => {
    if (!doc) return;
    downloadBlob(
      new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }),
      `${baseName}.json`,
    );
    notify('Document exported', 'success');
    setOpen(false);
  };

  return (
    <div className="export-menu" ref={ref}>
      <button
        type="button"
        className={`button subtle export-trigger${open ? ' open' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download size={15} />
        <span>Export</span>
        <ChevronDown size={13} className="chevron" />
      </button>
      {open && (
        <div className="popover export-popover" role="menu">
          <div className="popover-label">Export diagram</div>
          <button
            type="button"
            className="popover-item"
            onClick={exportSvg}
            disabled={!valid}
            role="menuitem"
          >
            <FileCode2 size={17} />
            <span>
              <strong>SVG</strong>
              <small>Crisp vector for docs and design tools</small>
            </span>
          </button>
          <button
            type="button"
            className="popover-item"
            onClick={exportPng}
            disabled={!valid || busy}
            role="menuitem"
          >
            {busy ? <Loader2 size={17} className="spin" /> : <ImageIcon size={17} />}
            <span>
              <strong>PNG</strong>
              <small>2× raster image with the current theme</small>
            </span>
          </button>
          <div className="popover-divider" />
          <button type="button" className="popover-item" onClick={exportJson} role="menuitem">
            <Braces size={17} />
            <span>
              <strong>JSON</strong>
              <small>Full document, positions and settings</small>
            </span>
          </button>
          {!valid && <div className="popover-note">Fix the syntax errors to export an image.</div>}
        </div>
      )}
    </div>
  );
}
