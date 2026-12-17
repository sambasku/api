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
  /** Pencari unik (tap hasil pencarian) hari ini + kemarin; sumber yang tak punya sinyal ini mengosongkan. */
  recentSearchers?: number;
  /** Pencari unik 6 hari sebelum kemarin (baseline). */
  baselineSearchers?: number;
  /** Penulis "berencana hadir" unik 7 hari terakhir (acara). */
  recentGoers?: number;
  /** Pemberi reaksi unik 2 hari terakhir (pantun). */
  recentReactors?: number;
  /** Pengali skor mentah (acara: makin dekat tanggal makin besar); default 1. */
  boost?: number;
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
/** Kata dengan >= ini downvote DAN downvote > upvote dianggap bermasalah (pola tab "perlu dicek") dan tidak ikut trending. */
export const MIN_DOWNVOTES_PENALTY = 3;
/** Tap pencarian lebih jarang dari view, ambang lebih rendah. */
export const MIN_UNIQUE_SEARCHERS = 3;
export const MIN_UNIQUE_GOERS = 3;
export const MIN_UNIQUE_REACTORS = 3;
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

  const searched = candidates.filter((c) => (c.recentSearchers ?? 0) >= MIN_UNIQUE_SEARCHERS);
  const going = candidates.filter((c) => (c.recentGoers ?? 0) >= MIN_UNIQUE_GOERS);
  const reacted = candidates.filter((c) => (c.recentReactors ?? 0) >= MIN_UNIQUE_REACTORS);
  const boost = (c: TrendingCandidate) => c.boost ?? 1;

  const velocityRaw = (recent: number, baselineCount: number) => {
    const baseline = baselineCount * BASELINE_SCALE;
    return ((recent + VELOCITY_SMOOTHING) / (baseline + VELOCITY_SMOOTHING)) * Math.log1p(recent);
  };
  const viewedPct = percentiles(
    viewed.map((c) => velocityRaw(c.recentViewers, c.baselineViewers) * boost(c)),
  );
  const searchedPct = percentiles(
    searched.map((c) => velocityRaw(c.recentSearchers ?? 0, c.baselineSearchers ?? 0) * boost(c)),
  );
  const goingPct = percentiles(going.map((c) => (c.recentGoers ?? 0) * boost(c)));
  const reactedPct = percentiles(reacted.map((c) => (c.recentReactors ?? 0) * boost(c)));
  const commentedPct = percentiles(commented.map((c) => c.recentCommenters * boost(c)));

  const best = new Map<string, ScoredEntity>();
  const offer = (entityId: string, reason: FeedTrendingReason, score: number) => {
    const cur = best.get(entityId);
    if (!cur || score > cur.score) best.set(entityId, { entityId, reason, score });
  };
  viewed.forEach((c, i) => offer(c.entityId, 'viewed', viewedPct[i]));
  commented.forEach((c, i) => offer(c.entityId, 'commented', commentedPct[i]));
  searched.forEach((c, i) => offer(c.entityId, 'searched', searchedPct[i]));
  going.forEach((c, i) => offer(c.entityId, 'going', goingPct[i]));
  reacted.forEach((c, i) => offer(c.entityId, 'reacted', reactedPct[i]));

  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, TOP_PER_TYPE);
}

/** Gabung hasil dua query agregat (views, commenters) jadi kandidat. */
export function mergeSignals(
  views: { entityId: string; recent: number; baseline: number }[],
  commenters: { entityId: string; commenters: number }[],
  searches: { entityId: string; recent: number; baseline: number }[] = [],
  goers: { entityId: string; goers: number }[] = [],
  reactors: { entityId: string; reactors: number }[] = [],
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
  for (const g of goers) get(g.entityId).recentGoers = g.goers;
  for (const r of reactors) get(r.entityId).recentReactors = r.reactors;
  for (const s of searches) {
    const c = get(s.entityId);
    c.recentSearchers = s.recent;
    c.baselineSearchers = s.baseline;
  }
  return [...map.values()];
}
