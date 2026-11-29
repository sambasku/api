import { describe, expect, it } from 'vitest';
import { computePetakateTiles } from '../../domain/tiles';
import { normalizePetakateLemma } from '../../domain/normalize-guess';

describe('computePetakateTiles', () => {
  it('BUKU vs UUUU → absent, correct, absent, correct', () => {
    const answer = normalizePetakateLemma('BUKU');
    const guess = normalizePetakateLemma('UUUU');
    expect(computePetakateTiles(answer, guess)).toEqual([
      'absent',
      'correct',
      'absent',
      'correct',
    ]);
  });
});