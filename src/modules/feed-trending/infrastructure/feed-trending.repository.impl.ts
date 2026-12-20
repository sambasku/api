import { desc, eq, sql } from 'drizzle-orm';
import { feedTrending } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedTrendingSnapshotKey } from '../domain/feed-trending-snapshot-key';
import type {
  FeedTrendingRepository,
  FeedTrendingRow,
} from '../domain/feed-trending.repository';

export class FeedTrendingRepositoryImpl implements FeedTrendingRepository {
  constructor(private readonly db: AppDatabase) {}

  async replaceGeneration(rows: FeedTrendingRow[], now: Date): Promise<number | null> {
    if (rows.length === 0) return null;

    const [maxRow] = await this.db
      .select({ generation: feedTrending.generation })
      .from(feedTrending)
      .orderBy(desc(feedTrending.generation))
      .limit(1);

    if (maxRow) {
      const current = await this.db
        .select({
          entityType: feedTrending.entityType,
          entityId: feedTrending.entityId,
          reason: feedTrending.reason,
          score: feedTrending.score,
        })
        .from(feedTrending)
        .where(eq(feedTrending.generation, maxRow.generation));
      if (
        feedTrendingSnapshotKey(current) === feedTrendingSnapshotKey(rows)
      ) {
        // Snapshot sama → jangan INSERT generation baru / DELETE (single-writer).
        return maxRow.generation;
      }
    }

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
