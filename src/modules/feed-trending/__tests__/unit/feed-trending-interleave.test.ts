import { describe, it, expect } from 'vitest';
import { interleave } from '../../domain/feed-trending-interleave';

const bucket = (key: string, n: number, weight?: number) => ({
  key,
  weight,
  items: Array.from({ length: n }, (_, i) => `${key}${i}`),
});

describe('interleave: slot minimum "Baru"', () => {
  const trending = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((k) => bucket(k, 5));

  it('tanpa jaminan, bobot 0.6 vs 8 bucket menenggelamkan "new"', () => {
    const out = interleave([...trending, bucket('new', 10, 0.6)]);
    expect(out.slice(0, 20).filter((x) => x.startsWith('new')).length).toBeLessThan(3);
  });

  it('dengan jaminan: tiap jendela 4 item berurutan berisi >= 1 "new"', () => {
    const out = interleave([...trending, bucket('new', 10, 0.6)], { key: 'new', every: 4 });
    for (let i = 0; i + 4 <= 24; i++) {
      expect(out.slice(i, i + 4).some((x) => x.startsWith('new'))).toBe(true);
    }
  });

  it('bucket "new" habis: sisanya tetap terisi, tidak macet', () => {
    const out = interleave([bucket('a', 6), bucket('new', 1)], { key: 'new', every: 4 });
    expect(out).toHaveLength(7);
    expect(out.filter((x) => x.startsWith('new'))).toHaveLength(1);
  });

  it('tanpa bucket "new" sama sekali: tidak error', () => {
    expect(interleave([bucket('a', 3)], { key: 'new', every: 4 })).toHaveLength(3);
  });
});
