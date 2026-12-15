import { createContext } from 'react';

export interface CanvasActions {
  editEdgeLabel: (id: string, position: { x: number; y: number }) => void;
}

export const CanvasActionsContext = createContext<CanvasActions | null>(null);
