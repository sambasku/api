/** Baris trending yang lolos visibilitas (dibaca saat request, bukan snapshot). */
export interface TrendingFeedRow {
  generation: number;
  entityType: 'word' | 'place';
  entityId: string;
  reason: 'viewed' | 'commented' | 'searched';
  score: number;
  /** Judul tampil: lemma kata / nama wisata. */
  title: string;
  /** Slug wisata (target route); null untuk kata. */
  slug: string | null;
  createdAt: Date;
  /** Waktu snapshot dihitung (basi bila Dagu mati). */
  computedAt: Date;
  previewImageUrl: string | null;
}

export interface FeedTrendingFeedRepository {
  /**
   * Satu query: generation terpilih (cursor, fallback ke terbaru bila sudah
   * di-prune) JOIN visibilitas + exclude-self + kill switch `fyp_enabled`.
   * Kill switch mati / snapshot kosong = `[]`.
   */
  listVisible(opts: {
    generation?: number;
    excludeUserId?: string;
  }): Promise<TrendingFeedRow[]>;
}
