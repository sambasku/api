import type { FeedTrendingReason } from '@/shared/database/drizzle/schema/feed-trending.schema';

export interface FeedTrendingRow {
  entityType: string;
  entityId: string;
  reason: FeedTrendingReason;
  score: number;
}

export interface FeedTrendingRepository {
  /**
   * Tulis satu generation baru (satu statement INSERT, atomik) lalu buang
   * semua kecuali 2 generation terakhir. Snapshot identik dengan generation
   * aktif = skip tulis, return generation lama. Rows kosong = tidak menulis
   * (snapshot lama tetap dilayani), return null.
   */
  replaceGeneration(rows: FeedTrendingRow[], now: Date): Promise<number | null>;
}
