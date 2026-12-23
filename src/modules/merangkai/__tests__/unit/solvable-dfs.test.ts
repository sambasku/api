import { describe, expect, it } from 'vitest';
import { hasSolvableWord } from '../../domain/solvable-dfs';

function boardWith(cells: Record<number, string>): string[] {
  return Array.from({ length: 36 }, (_, i) => cells[i] ?? 'X');
}

describe('hasSolvableWord', () => {
  const pool = new Set(['KATA', 'KATAK']);

  it('menemukan kata di hex yang bersebelahan', () => {
    const board = boardWith({ 0: 'K', 1: 'A', 2: 'T', 3: 'A' });
    expect(hasSolvableWord(board, pool, new Set())).toBe(true);
  });

  it('lanjut ke kata lebih panjang saat awalannya sudah ditemukan', () => {
    const board = boardWith({ 0: 'K', 1: 'A', 2: 'T', 3: 'A', 4: 'K' });
    expect(hasSolvableWord(board, pool, new Set(['KATA']))).toBe(true);
    expect(hasSolvableWord(board, pool, pool)).toBe(false);
  });

  it('huruf yang tidak bersebelahan tidak dihitung', () => {
    const board = boardWith({ 0: 'K', 2: 'A', 4: 'T', 12: 'A' });
    expect(hasSolvableWord(board, pool, new Set())).toBe(false);
  });

  it('memangkas rantai yang bukan awalan kata', () => {
    // Papan seragam: 36 sel x jutaan rantai kalau tidak dipangkas.
    let reads = 0;
    const board = new Proxy(Array<string>(36).fill('A'), {
      get(target, key, receiver) {
        reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    expect(hasSolvableWord(board, new Set(['ABABABAB']), new Set())).toBe(false);
    expect(reads).toBeLessThan(1000);
  });
});
