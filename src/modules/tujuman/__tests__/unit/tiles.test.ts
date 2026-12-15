import { describe, expect, it } from 'vitest';
import { computeTujumanTiles } from '../../domain/tiles';
import { normalizeTujumanLemma } from '../../domain/normalize-guess';

describe('computeTujumanTiles', () => {
  it('BUKU vs UUUU → absent, correct, absent, correct', () => {
    const answer = normalizeTujumanLemma('BUKU');
    const guess = normalizeTujumanLemma('UUUU');
    expect(computeTujumanTiles(answer, guess)).toEqual([
      'absent',
      'correct',
      'absent',
      'correct',
    ]);
  });
});