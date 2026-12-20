import { describe, expect, it } from 'vitest';
import { seedMerangkaiBoard } from '../../domain/board-generator';
import { hasSolvableWord } from '../../domain/solvable-dfs';
import type { MerangkaiPoolWord } from '../../domain/merangkai-pool-word';
import { mulberry32 } from '../../domain/random';
import { MERANGKAI_CELL_COUNT } from '../../domain/merangkai-constants';

function mockPool(): MerangkaiPoolWord[] {
  const words = [
    'KATA',
    'AIR',
    'MAKAN',
    'JALAN',
    'BUDI',
    'ASAM',
    'IKAN',
    'RUM',
    'SAM',
    'BAS',
    'LAM',
    'RAN',
    'TAS',
    'SAP',
    'BAP',
    'KAL',
    'MAL',
    'BAR',
    'TAR',
    'MAR',
    'KAR',
    'SUR',
    'BUR',
    'JUR',
  ];
  return words.map((lemma, i) => ({
    wordId: `w${i}`,
    lemma,
    normalized: lemma,
    length: lemma.length,
  }));
}

describe('board-generator', () => {
  it('seeds 36 letters and at least one solvable word', () => {
    const rng = mulberry32(42);
    const result = seedMerangkaiBoard(mockPool(), rng);
    expect(result).not.toBeNull();
    expect(result!.board).toHaveLength(MERANGKAI_CELL_COUNT);
    expect(result!.board.every((ch) => /^[A-Z]$/.test(ch))).toBe(true);
    expect(
      hasSolvableWord(result!.board, result!.poolSet, new Set()),
    ).toBe(true);
  });
});