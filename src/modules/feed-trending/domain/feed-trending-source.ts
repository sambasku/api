import type { TrendingCandidate } from './feed-trending-score';

/**
 * Sumber kandidat satu tipe entitas. Tipe baru = satu berkas di
 * `infrastructure/sources/` + satu baris di `FEED_TRENDING_SOURCES`
 * (lihat docs/api/82-api-feed-trending.md).
 */
export interface FeedTrendingSource {
  /** Nilai `feed_trending.entity_type`. */
  readonly entityType: string;
  /**
   * Kandidat published saja (status, soft-delete, label terlarang sudah
   * disaring), maksimal beberapa ratus baris teratas. Tanpa N+1: satu query
   * agregat views + satu query agregat komentar.
   */
  loadCandidates(now: Date): Promise<TrendingCandidate[]>;
}

export const MS_DAY = 24 * 60 * 60 * 1000;
/** Batas kandidat per query agregat (menjaga memori + waktu job). */
export const CANDIDATE_LIMIT = 300;
