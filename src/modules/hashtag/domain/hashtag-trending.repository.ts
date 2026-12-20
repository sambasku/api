import type { HashtagTrendingCandidate } from './hashtag-trending-score';
import type { HashtagTrendingWindows } from './hashtag-trending-windows';

export interface HashtagTrendingRow {
  hashtagId: string;
  tag: string;
  score: number;
  recentAuthors: number;
}

/** Item read-path hub (tanpa skor mentah). */
export interface HashtagTrendingListItem {
  tag: string;
  recentAuthors: number;
}

export interface HashtagTrendingRepository {
  /** Agregat penulis unik per tag di jendela recent + baseline (exclude blocked). */
  loadCandidates(
    windows: HashtagTrendingWindows,
    now: Date,
  ): Promise<HashtagTrendingCandidate[]>;

  /**
   * Tulis generation baru lalu buang kecuali 2 terbaru.
   * Snapshot identik dengan generation aktif → skip tulis, return generation lama.
   * Rows kosong → tidak menulis (snapshot lama tetap), return null.
   */
  replaceGeneration(
    rows: HashtagTrendingRow[],
    now: Date,
  ): Promise<number | null>;

  /** Snapshot generation aktif, urut skor turun. Kosong → []. */
  listActive(limit: number): Promise<HashtagTrendingListItem[]>;
}
