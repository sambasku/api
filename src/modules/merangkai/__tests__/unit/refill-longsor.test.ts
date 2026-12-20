import { describe, it, expect } from 'vitest';
import { cellIndex } from '../../domain/hex-grid';
import { refillLongsorAfterWord } from '../../domain/refill-longsor';

describe('refillLongsorAfterWord', () => {
  it('clears path cells and returns full grid replacements', () => {
    const board = Array.from({ length: 36 }, (_, i) => String.fromCharCode(65 + (i % 26)));
    const path = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ];
    let n = 0;
    const rng = () => {
      n += 1;
      return (n % 17) / 17;
    };
    const res = refillLongsorAfterWord(
      board,
      path,
      [],
      new Set(['ABC']),
      new Set(),
      ['ABC'],
      rng,
    );
    expect(res.replacements.length).toBeGreaterThan(0);
    expect(board[cellIndex(0, 0)].length).toBeGreaterThan(0);
  });
});