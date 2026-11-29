import type { PetakateTileState } from '@/shared/database/drizzle/schema/petakate.schema';

/**
 * Dua pass (hijau lalu kuning) - lihat docs/PETAKATE.md.
 * Input sudah dinormalisasi dan panjang sama.
 */
export function computePetakateTiles(
  answer: string,
  guess: string,
): PetakateTileState[] {
  const n = answer.length;
  const tiles: PetakateTileState[] = Array.from({ length: n }, () => 'absent');
  const remaining = new Map<string, number>();
  for (const ch of answer) {
    remaining.set(ch, (remaining.get(ch) ?? 0) + 1);
  }

  for (let i = 0; i < n; i++) {
    const g = guess[i]!;
    const a = answer[i]!;
    if (g === a) {
      tiles[i] = 'correct';
      remaining.set(g, (remaining.get(g) ?? 0) - 1);
    }
  }

  for (let i = 0; i < n; i++) {
    if (tiles[i] === 'correct') continue;
    const g = guess[i]!;
    const left = remaining.get(g) ?? 0;
    if (left > 0) {
      tiles[i] = 'present';
      remaining.set(g, left - 1);
    }
  }

  return tiles;
}