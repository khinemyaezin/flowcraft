export type ThemeName = 'dark' | 'light';

export interface DiagramTheme {
  name: ThemeName;
  background: string;
  grid: string;
  nodeFill: string;
  nodeStroke: string;
  nodeText: string;
  nodeSubtle: string;
  edge: string;
  edgeLabelBg: string;
  edgeLabelText: string;
  accent: string;
  accentSoft: string;
  subgraphFill: string;
  subgraphStroke: string;
  subgraphText: string;
  selection: string;
  markerFill: string;
}

export const diagramThemes: Record<ThemeName, DiagramTheme> = {
  light: {
    name: 'light',
    background: '#fbfbf9',
    grid: '#e6e9e7',
    nodeFill: '#ffffff',
    nodeStroke: '#c7d2cf',
    nodeText: '#16201f',
    nodeSubtle: '#5c6b68',
    edge: '#6b7f7b',
    edgeLabelBg: '#f4f7f6',
    edgeLabelText: '#33423f',
    accent: '#0f766e',
    accentSoft: '#d5f5ef',
    subgraphFill: 'rgba(15, 118, 110, 0.045)',
    subgraphStroke: '#a7dcd3',
    subgraphText: '#33726b',
    selection: '#0d9488',
    markerFill: '#6b7f7b',
  },
  dark: {
    name: 'dark',
    background: '#0c1112',
    grid: '#1a2526',
    nodeFill: '#141d1f',
    nodeStroke: '#31474a',
    nodeText: '#e6f2f0',
    nodeSubtle: '#8fa7a3',
    edge: '#6f948f',
    edgeLabelBg: '#111a1b',
    edgeLabelText: '#c3d7d3',
    accent: '#2dd4bf',
    accentSoft: '#123c39',
    subgraphFill: 'rgba(45, 212, 191, 0.045)',
    subgraphStroke: '#24524d',
    subgraphText: '#73b7ad',
    selection: '#2dd4bf',
    markerFill: '#6f948f',
  },
};
