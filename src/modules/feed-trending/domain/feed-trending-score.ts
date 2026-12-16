import type { FeedTrendingReason } from '@/shared/database/drizzle/schema/feed-trending.schema';

/** Sinyal mentah satu entitas, dikumpulkan oleh `FeedTrendingSource`. */
export interface TrendingCandidate {
  entityId: string;
  /** Baris `*_views` hari WIB ini + kemarin (viewer unik per hari, dijumlah). */
  recentViewers: number;
  /** Baris `*_views` 6 hari sebelum kemarin (baseline). */
  baselineViewers: number;
  /** Penulis komentar unik 24 jam terakhir (tanpa pemilik entitas). */
  recentCommenters: number;
}

export interface ScoredEntity {
  entityId: string;
  reason: FeedTrendingReason;
  /** Percentile 0..1 dalam (tipe entitas, reason). */
  score: number;
}

/** H7: ambang minimum supaya 1-2 view palsu tidak bisa memicu trending. */
export const MIN_UNIQUE_VIEWERS = 5;
export const MIN_UNIQUE_COMMENTERS = 2;
/** H8: smoothing velocity, entitas baru dengan baseline 0 tidak jadi tak terhingga. */
export const VELOCITY_SMOOTHING = 3;
/** Jendela recent = 2 hari, baseline = 6 hari: skala baseline ke 2 hari. */
const BASELINE_SCALE = 2 / 6;
/** Batas baris per tipe entitas per generation. */
export const TOP_PER_TYPE = 50;

/** Mid-rank percentile: nilai sama berbagi percentile yang sama. */
function percentiles(raws: number[]): number[] {
  const n = raws.length;
  return raws.map((x) => {
    let below = 0;
    let equal = 0;
    for (const y of raws) {
      if (y < x) below += 1;
      else if (y === x) equal += 1;
    }
    return (below + equal / 2) / n;
  });
}

/**
 * Skor satu tipe entitas. Per entitas dipilih reason dengan percentile
 * tertinggi (seri: `viewed` menang). Hasil urut skor turun, dipotong
 * `TOP_PER_TYPE`.
 */
export function scoreCandidates(candidates: TrendingCandidate[]): ScoredEntity[] {
  const viewed = candidates.filter((c) => c.recentViewers >= MIN_UNIQUE_VIEWERS);
  const commented = candidates.filter((c) => c.recentCommenters >= MIN_UNIQUE_COMMENTERS);

  const viewedRaw = viewed.map((c) => {
    const baseline = c.baselineViewers * BASELINE_SCALE;
    const velocity = (c.recentViewers + VELOCITY_SMOOTHING) / (baseline + VELOCITY_SMOOTHING);
    return velocity * Math.log1p(c.recentViewers);
  });
  const viewedPct = percentiles(viewedRaw);
  const commentedPct = percentiles(commented.map((c) => c.recentCommenters));

  const best = new Map<string, ScoredEntity>();
  const offer = (entityId: string, reason: FeedTrendingReason, score: number) => {
    const cur = best.get(entityId);
    if (!cur || score > cur.score) best.set(entityId, { entityId, reason, score });
  };
  viewed.forEach((c, i) => offer(c.entityId, 'viewed', viewedPct[i]));
  commented.forEach((c, i) => offer(c.entityId, 'commented', commentedPct[i]));

  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, TOP_PER_TYPE);
}

/** Gabung hasil dua query agregat (views, commenters) jadi kandidat. */
export function mergeSignals(
  views: { entityId: string; recent: number; baseline: number }[],
  commenters: { entityId: string; commenters: number }[],
): TrendingCandidate[] {
  const map = new Map<string, TrendingCandidate>();
  const get = (entityId: string) => {
    let c = map.get(entityId);
    if (!c) {
      c = { entityId, recentViewers: 0, baselineViewers: 0, recentCommenters: 0 };
      map.set(entityId, c);
    }
    return c;
  };
  for (const v of views) {
    const c = get(v.entityId);
    c.recentViewers = v.recent;
    c.baselineViewers = v.baseline;
  }
  for (const m of commenters) get(m.entityId).recentCommenters = m.commenters;
  return [...map.values()];
}
