import {
  MERANGKAI_COLS,
  MERANGKAI_ROWS,
} from './merangkai-constants';

export type HexCell = { r: number; c: number };

const EVEN_NEIGHBORS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
];
const ODD_NEIGHBORS: readonly [number, number][] = [
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, 0],
  [1, 1],
];

export function isInBounds(r: number, c: number): boolean {
  return r >= 0 && r < MERANGKAI_ROWS && c >= 0 && c < MERANGKAI_COLS;
}

export function cellKey(r: number, c: number): string {
  return `${r},${c}`;
}

export function cellIndex(r: number, c: number): number {
  return r * MERANGKAI_COLS + c;
}

export function indexToCell(index: number): HexCell {
  return { r: Math.floor(index / MERANGKAI_COLS), c: index % MERANGKAI_COLS };
}

export function hexNeighbors(r: number, c: number): HexCell[] {
  const deltas = r % 2 === 0 ? EVEN_NEIGHBORS : ODD_NEIGHBORS;
  const out: HexCell[] = [];
  for (const [dr, dc] of deltas) {
    const nr = r + dr;
    const nc = c + dc;
    if (isInBounds(nr, nc)) out.push({ r: nr, c: nc });
  }
  return out;
}

export function isAdjacent(a: HexCell, b: HexCell): boolean {
  for (const n of hexNeighbors(a.r, a.c)) {
    if (n.r === b.r && n.c === b.c) return true;
  }
  return false;
}

/** Path contiguous hex edges, no cell reuse. */
export function isValidHexPath(cells: readonly HexCell[]): boolean {
  if (cells.length === 0) return false;
  const seen = new Set<string>();
  for (const cell of cells) {
    if (!isInBounds(cell.r, cell.c)) return false;
    const k = cellKey(cell.r, cell.c);
    if (seen.has(k)) return false;
    seen.add(k);
  }
  for (let i = 1; i < cells.length; i++) {
    if (!isAdjacent(cells[i - 1]!, cells[i]!)) return false;
  }
  return true;
}

export function readChainFromBoard(
  board: readonly string[],
  cells: readonly HexCell[],
): string {
  return cells.map((cell) => board[cellIndex(cell.r, cell.c)] ?? '').join('');
}