import {
  MERANGKAI_CELL_COUNT,
  MERANGKAI_SEED_WORD_COUNT,
} from './merangkai-constants';
import {
  cellIndex,
  cellKey,
  hexNeighbors,
  type HexCell,
} from './hex-grid';
import type { MerangkaiPoolWord } from './merangkai-pool-word';
import { buildLetterWeights, fillEmptyCells } from './letter-bag';
import { hasSolvableWord } from './solvable-dfs';

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function randomPath(
  length: number,
  occupied: Set<string>,
  rng: () => number,
): HexCell[] | null {
  const starts: HexCell[] = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      if (!occupied.has(cellKey(r, c))) starts.push({ r, c });
    }
  }
  shuffle(starts, rng);
  for (const start of starts) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const path: HexCell[] = [start];
      const used = new Set<string>([cellKey(start.r, start.c)]);
      let cur = start;
      let ok = true;
      for (let step = 1; step < length; step++) {
        const neighbors = shuffle(hexNeighbors(cur.r, cur.c), rng).filter(
          (n) => !used.has(cellKey(n.r, n.c)) && !occupied.has(cellKey(n.r, n.c)),
        );
        if (neighbors.length === 0) {
          ok = false;
          break;
        }
        cur = neighbors[0]!;
        used.add(cellKey(cur.r, cur.c));
        path.push(cur);
      }
      if (ok && path.length === length) return path;
    }
  }
  return null;
}

export type MerangkaiBoardSeedResult = {
  board: string[];
  reserveQueue: string[];
  poolSet: Set<string>;
};

/**
 * Seed board with MERANGKAI_SEED_WORD_COUNT paths + filler; build reserve queue.
 */
export function seedMerangkaiBoard(
  pool: readonly MerangkaiPoolWord[],
  rng: () => number,
): MerangkaiBoardSeedResult | null {
  if (pool.length < MERANGKAI_SEED_WORD_COUNT + 5) return null;
  const poolSet = new Set(pool.map((p) => p.normalized));
  const weights = buildLetterWeights(pool.map((p) => p.normalized));
  const candidates = shuffle([...pool], rng);
  const board = Array<string>(MERANGKAI_CELL_COUNT).fill('');
  const occupied = new Set<string>();
  const seeded = new Set<string>();

  let pickIdx = 0;
  for (let w = 0; w < MERANGKAI_SEED_WORD_COUNT; w++) {
    let placed = false;
    while (pickIdx < candidates.length && !placed) {
      const word = candidates[pickIdx++]!;
      if (seeded.has(word.normalized)) continue;
      const path = randomPath(word.length, occupied, rng);
      if (!path) continue;
      for (let i = 0; i < word.length; i++) {
        const cell = path[i]!;
        const idx = cellIndex(cell.r, cell.c);
        board[idx] = word.normalized[i]!;
        occupied.add(cellKey(cell.r, cell.c));
      }
      seeded.add(word.normalized);
      placed = true;
    }
    if (!placed) return null;
  }

  fillEmptyCells(board, weights, rng);
  if (!hasSolvableWord(board, poolSet, new Set())) {
    return null;
  }

  const reserveQueue = shuffle(
    pool
      .map((p) => p.normalized)
      .filter((n) => !seeded.has(n)),
    rng,
  ).slice(0, Math.max(20, pool.length));

  return { board, reserveQueue, poolSet };
}