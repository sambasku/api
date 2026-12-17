import { sql } from 'drizzle-orm';
import { feedTrending } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import type {
  FeedTrendingRepository,
  FeedTrendingRow,
} from '../domain/feed-trending.repository';

export class FeedTrendingRepositoryImpl implements FeedTrendingRepository {
  constructor(private readonly db: AppDatabase) {}

  async replaceGeneration(rows: FeedTrendingRow[], now: Date): Promise<number | null> {
    if (rows.length === 0) return null;
    const generation = Math.floor(now.getTime() / 1000);
    await this.db
      .insert(feedTrending)
      .values(rows.map((r) => ({ ...r, generation, computedAt: now })))
      .onConflictDoNothing();
    // Simpan 2 generation terakhir (cursor berjalan tidak putus).
    await this.db.run(sql`
      delete from feed_trending where generation < (
        select min(g) from (
          select distinct generation as g from feed_trending order by g desc limit 2
        )
      )
    `);
    return generation;
  }
}
