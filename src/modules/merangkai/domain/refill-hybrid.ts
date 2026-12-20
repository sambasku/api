import {
  MERANGKAI_REFILL_PASS_A_ATTEMPTS,
  MERANGKAI_CELL_COUNT,
} from './merangkai-constants';
import {
  cellIndex,
  cellKey,
  hexNeighbors,
  type HexCell,
} from './hex-grid';
import { buildLetterWeights, fillEmptyCells, pickRandomLetter } from './letter-bag';
import { hasSolvableWord } from './solvable-dfs';

export type MerangkaiReplacement = { r: number; c: number; letter: string };

function plantWordOnBoard(
  board: string[],
  word: string,
  rng: () => number,
  preferIndices: readonly number[],
): HexCell[] | null {
  const occupied = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    if (board[i]) {
      const r = Math.floor(i / 6);
      const c = i % 6;
      occupied.add(cellKey(r, c));
    }
  }

  const tryFrom = (start: HexCell): HexCell[] | null => {
    const path: HexCell[] = [start];
    const used = new Set<string>([cellKey(start.r, start.c)]);
    let cur = start;
    for (let step = 1; step < word.length; step++) {
      const neighbors = hexNeighbors(cur.r, cur.c).filter(
        (n) => !used.has(cellKey(n.r, n.c)),
      );
      if (neighbors.length === 0) return null;
      const pick = neighbors[Math.floor(rng() * neighbors.length)]!;
      used.add(cellKey(pick.r, pick.c));
      path.push(pick);
      cur = pick;
    }
    return path;
  };

  const starts: HexCell[] = [];
  for (const idx of preferIndices) {
    const r = Math.floor(idx / 6);
    const c = idx % 6;
    starts.push({ r, c });
  }
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      starts.push({ r, c });
    }
  }

  for (const start of starts) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const path = tryFrom(start);
      if (!path || path.length !== word.length) continue;
      for (let i = 0; i < word.length; i++) {
        const cell = path[i]!;
        board[cellIndex(cell.r, cell.c)] = word[i]!;
      }
      return path;
    }
  }
  return null;
}

export function refillAfterWord(
  board: string[],
  pathCells: readonly HexCell[],
  reserveQueue: string[],
  poolSet: ReadonlySet<string>,
  foundSet: ReadonlySet<string>,
  poolWordsForWeights: readonly string[],
  rng: () => number,
): { replacements: MerangkaiReplacement[]; reserveQueue: string[] } {
  const indices = pathCells.map((cell) => cellIndex(cell.r, cell.c));
  const weights = buildLetterWeights(poolWordsForWeights);
  for (let attempt = 0; attempt < MERANGKAI_REFILL_PASS_A_ATTEMPTS; attempt++) {
    const trial = [...board];
    for (const idx of indices) {
      trial[idx] = pickRandomLetter(weights, rng);
    }
    fillEmptyCells(trial, weights, rng);
    if (hasSolvableWord(trial, poolSet, foundSet)) {
      for (const idx of indices) {
        board[idx] = trial[idx]!;
      }
      return {
        replacements: pathCells.map((cell) => ({
          r: cell.r,
          c: cell.c,
          letter: board[cellIndex(cell.r, cell.c)]!,
        })),
        reserveQueue,
      };
    }
  }

  const queue = [...reserveQueue];
  let word = queue.shift();
  while (word) {
    const trial = [...board];
    const planted = plantWordOnBoard(trial, word, rng, indices);
    if (planted) {
      fillEmptyCells(trial, weights, rng);
      for (let i = 0; i < MERANGKAI_CELL_COUNT; i++) {
        board[i] = trial[i]!;
      }
      return {
        replacements: pathCells.map((cell) => ({
          r: cell.r,
          c: cell.c,
          letter: board[cellIndex(cell.r, cell.c)]!,
        })),
        reserveQueue: queue,
      };
    }
    word = queue.shift();
  }

  // Last resort: refill path only with random (Pass B should almost always work).
  for (const idx of indices) {
    board[idx] = pickRandomLetter(weights, rng);
  }
  return {
    replacements: pathCells.map((cell) => ({
      r: cell.r,
      c: cell.c,
      letter: board[cellIndex(cell.r, cell.c)]!,
    })),
    reserveQueue: queue,
  };
}