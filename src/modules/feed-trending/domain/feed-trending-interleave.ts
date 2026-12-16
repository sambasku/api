/**
 * Susun urutan chip Rekomendasi: campur bucket (tipe entitas trending +
 * "Baru") supaya feed tidak monoton. Pure, deterministik per seed.
 */

/** Hash FNV-1a 32-bit -> [0,1). Dipakai untuk jitter stabil per generation. */
export function stableUnit(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

/** Selisih skor persentil (0-1) yang dianggap "sama kuat" oleh jitter. */
export const JITTER_RANGE = 0.08;

/** Skor + jitter deterministik (generation sama = urutan sama lintas halaman). */
export function jitteredScore(score: number, seed: string): number {
  return score + stableUnit(seed) * JITTER_RANGE;
}

/** Maksimal item beruntun dari bucket yang sama (selama masih ada bucket lain). */
export const MAX_CONSECUTIVE = 2;

/**
 * Round-robin berbobot antar bucket. Tiap bucket sudah terurut prioritas.
 * Pilih bucket dengan `placed/weight` terkecil; bucket yang sudah beruntun
 * MAX_CONSECUTIVE dilewati kecuali tak ada pilihan lain.
 */
export function interleave<T>(
  buckets: { key: string; weight?: number; items: T[] }[],
  /** Slot minimum: tiap `every` item ada >= 1 dari bucket `key` (selama bucket itu masih punya item). */
  guarantee?: { key: string; every: number },
): T[] {
  const queues = buckets
    .filter((b) => b.items.length > 0)
    .map((b) => ({
      key: b.key,
      weight: b.weight ?? 1,
      items: b.items,
      next: 0,
      placed: 0,
    }));
  const out: T[] = [];
  let lastKey: string | null = null;
  let run = 0;
  let sinceGuaranteed = 0;

  for (;;) {
    const open = queues.filter((q) => q.next < q.items.length);
    if (open.length === 0) break;
    const allowed = open.filter(
      (q) => !(q.key === lastKey && run >= MAX_CONSECUTIVE),
    );
    const pool = allowed.length > 0 ? allowed : open;
    // Tie: urutan input buckets (stabil).
    let pick = pool[0]!;
    for (const q of pool) {
      if (q.placed / q.weight < pick.placed / pick.weight) pick = q;
    }
    // Slot minimum menang atas bobot (tapi tetap hormati batas beruntun).
    const forced =
      guarantee && sinceGuaranteed >= guarantee.every - 1
        ? pool.find((q) => q.key === guarantee.key)
        : undefined;
    if (forced) pick = forced;
    out.push(pick.items[pick.next++]!);
    pick.placed++;
    run = pick.key === lastKey ? run + 1 : 1;
    lastKey = pick.key;
    sinceGuaranteed = guarantee && pick.key === guarantee.key ? 0 : sinceGuaranteed + 1;
  }
  return out;
}
