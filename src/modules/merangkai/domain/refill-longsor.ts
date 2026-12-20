import { MERANGKAI_CELL_COUNT, MERANGKAI_REFILL_PASS_A_ATTEMPTS } from './merangkai-constants';
import { cellIndex, type HexCell } from './hex-grid';
import { buildLetterWeights, fillEmptyCells } from './letter-bag';
import { hasSolvableWord } from './solvable-dfs';
import type { MerangkaiReplacement } from './refill-hybrid';

export type MerangkaiLetterMove = {
  from_r: number;
  from_c: number;
  to_r: number;
  to_c: number;
  letter: string;
};

function collapseColumn(
  board: string[],
  col: number,
  cleared: Set<number>,
): MerangkaiLetterMove[] {
  const moves: MerangkaiLetterMove[] = [];
  const before: string[] = [];
  for (let r = 0; r < 6; r++) {
    const idx = cellIndex(r, col);
    before.push(cleared.has(idx) ? '' : (board[idx] ?? ''));
  }
  const stack: { r: number; letter: string }[] = [];
  for (let r = 0; r < 6; r++) {
    const letter = before[r];
    if (letter) stack.push({ r, letter });
  }
  for (let r = 5; r >= 0; r--) {
    board[cellIndex(r, col)] = '';
  }
  let writeRow = 5;
  for (let i = stack.length - 1; i >= 0; i--) {
    const src = stack[i]!;
    const toIdx = cellIndex(writeRow, col);
    board[toIdx] = src.letter;
    if (src.r !== writeRow) {
      moves.push({
        from_r: src.r,
        from_c: col,
        to_r: writeRow,
        to_c: col,
        letter: src.letter,
      });
    }
    writeRow--;
  }
  return moves;
}

export function refillLongsorAfterWord(
  board: string[],
  pathCells: readonly HexCell[],
  reserveQueue: string[],
  poolSet: ReadonlySet<string>,
  foundSet: ReadonlySet<string>,
  poolWordsForWeights: readonly string[],
  rng: () => number,
): {
  replacements: MerangkaiReplacement[];
  moves: MerangkaiLetterMove[];
  reserveQueue: string[];
} {
  const cleared = new Set(pathCells.map((cell) => cellIndex(cell.r, cell.c)));
  for (const idx of cleared) {
    board[idx] = '';
  }

  const allMoves: MerangkaiLetterMove[] = [];
  for (let c = 0; c < 6; c++) {
    allMoves.push(...collapseColumn(board, c, cleared));
  }

  const weights = buildLetterWeights(poolWordsForWeights);
  for (let attempt = 0; attempt < MERANGKAI_REFILL_PASS_A_ATTEMPTS; attempt++) {
    const trial = [...board];
    fillEmptyCells(trial, weights, rng);
    if (hasSolvableWord(trial, poolSet, foundSet)) {
      for (let i = 0; i < MERANGKAI_CELL_COUNT; i++) {
        board[i] = trial[i]!;
      }
      break;
    }
  }
  fillEmptyCells(board, weights, rng);

  const replacements: MerangkaiReplacement[] = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const idx = cellIndex(r, c);
      if (board[idx]) {
        replacements.push({ r, c, letter: board[idx]! });
      }
    }
  }

  return { replacements, moves: allMoves, reserveQueue };
}