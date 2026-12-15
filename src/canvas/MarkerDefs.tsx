import type { DiagramTheme } from '@/theme';

/**
 * UML marker definitions live at document level so React Flow edges can refer
 * to them with a plain marker id. The same shapes are emitted into exported
 * SVG files by the headless renderer.
 */
export function MarkerDefs({ theme }: { theme: DiagramTheme }) {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
    >
      <defs>
        <marker
          id="flowcraft-uml-triangle"
          viewBox="0 0 12 12"
          refX="11"
          refY="6"
          markerWidth="12"
          markerHeight="12"
          markerUnits="userSpaceOnUse"
          orient="auto-start-reverse"
        >
          <path
            d="M 0 0 L 12 6 L 0 12 Z"
            fill={theme.nodeFill}
            stroke={theme.edge}
            strokeWidth="1.2"
          />
        </marker>
        <marker
          id="flowcraft-uml-diamond"
          viewBox="0 0 16 12"
          refX="15"
          refY="6"
          markerWidth="16"
          markerHeight="12"
          markerUnits="userSpaceOnUse"
          orient="auto-start-reverse"
        >
          <path d="M 0 6 L 8 0 L 16 6 L 8 12 Z" fill={theme.edge} />
        </marker>
        <marker
          id="flowcraft-uml-diamond-open"
          viewBox="0 0 16 12"
          refX="15"
          refY="6"
          markerWidth="16"
          markerHeight="12"
          markerUnits="userSpaceOnUse"
          orient="auto-start-reverse"
        >
          <path
            d="M 0 6 L 8 0 L 16 6 L 8 12 Z"
            fill={theme.nodeFill}
            stroke={theme.edge}
            strokeWidth="1.2"
          />
        </marker>
      </defs>
    </svg>
  );
}
