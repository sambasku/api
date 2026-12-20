/** Baris trending yang lolos visibilitas (dibaca saat request, bukan snapshot). */
export interface TrendingFeedRow {
  generation: number;
  entityType:
    | 'word'
    | 'place'
    | 'cuisine'
    | 'karya'
    | 'usaha'
    | 'article'
    | 'event'
    | 'pantun'
    | 'tutur_adat'
    | 'bekesah';
  entityId: string;
  reason: 'viewed' | 'commented' | 'searched' | 'going' | 'reacted';
  score: number;
  /** Judul tampil: lemma kata / nama wisata / kuliner / judul karya. */
  title: string;
  /** Slug (target route) wisata/kuliner/karya; null untuk kata. */
  slug: string | null;
  createdAt: Date;
  /** Waktu snapshot dihitung (basi bila Dagu mati). */
  computedAt: Date;
  previewImageUrl: string | null;
}

export interface FeedTrendingFeedRepository {
  /**
   * Satu query: generation terpilih (cursor, fallback ke terbaru bila sudah
   * di-prune) + `UNION ALL` per tipe (INNER JOIN visibilitas) + exclude-self
   * + kill switch `fyp_enabled`. Kill switch mati / snapshot kosong = `[]`.
   * (api#142 #2: bukan N LEFT JOIN pada tiap baris snapshot.)
   */
  listVisible(opts: {
    /** Waktu acuan membuang acara yang sudah lewat. Default: sekarang. */
    now?: Date;
    generation?: number;
    excludeUserId?: string;
  }): Promise<TrendingFeedRow[]>;
}
