export const ID_RE = /^[A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF.-]*/;

export function decodeEntities(value: string): string {
  return value
    .replace(/#quot;/g, '"')
    .replace(/#124;/g, '|')
    .replace(/#amp;/g, '&')
    .replace(/#lt;/g, '<')
    .replace(/#gt;/g, '>')
    .replace(/#39;/g, "'")
    .replace(/#35;/g, '#');
}

export function stripComment(rawLine: string): string {
  const commentAt = rawLine.indexOf('%%');
  return (commentAt >= 0 ? rawLine.slice(0, commentAt) : rawLine).trim();
}

export function skipHorizontal(line: string, pos: number): number {
  while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t')) pos += 1;
  return pos;
}

export class LineError extends Error {
  col: number;

  constructor(message: string, col: number) {
    super(message);
    this.col = Math.max(1, col);
  }
}

export function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return decodeEntities(trimmed.slice(1, -1));
  }
  return trimmed;
}
