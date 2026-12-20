import { desc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { hashtagTrending } from '@/shared/database/drizzle/schema/hashtag-trending.schema';
import { tagNotFeedExcludedLemmaSql } from '../domain/hashtag-moderation-sql';
import type { HashtagTrendingCandidate } from '../domain/hashtag-trending-score';
import { hashtagTrendingSnapshotKey } from '../domain/hashtag-trending-snapshot-key';
import type { HashtagTrendingWindows } from '../domain/hashtag-trending-windows';
import type {
  HashtagTrendingListItem,
  HashtagTrendingRepository,
  HashtagTrendingRow,
} from '../domain/hashtag-trending.repository';

type AggRow = {
  tag_id: string;
  tag: string;
  recent_authors: number;
  baseline_authors: number;
};

type ListRow = {
  tag: string;
  recent_authors: number;
};

export class HashtagTrendingRepositoryImpl implements HashtagTrendingRepository {
  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(
    windows: HashtagTrendingWindows,
    now: Date,
  ): Promise<HashtagTrendingCandidate[]> {
    // Drizzle `mode: 'timestamp'` simpan unix detik - bandingkan detik, bukan ms.
    const toSec = (d: Date) => Math.floor(d.getTime() / 1000);
    const recentStart = toSec(windows.recentStart);
    const baselineStart = toSec(windows.baselineStart);
    const baselineEnd = toSec(windows.baselineEnd);
    const nowSec = toSec(now);

    // Satu query: COUNT DISTINCT author di recent + baseline (CASE).
    // Soft-deleted uses sudah dihapus di write-path → tidak perlu filter sumber.
    const rows = await this.db.all<AggRow>(sql`
      SELECT
        h.id AS tag_id,
        h.tag AS tag,
        COUNT(DISTINCT CASE
          WHEN u.created_at >= ${recentStart}
           AND u.created_at <= ${nowSec}
          THEN u.author_id END) AS recent_authors,
        COUNT(DISTINCT CASE
          WHEN u.created_at >= ${baselineStart}
           AND u.created_at < ${baselineEnd}
          THEN u.author_id END) AS baseline_authors
      FROM hashtag_uses u
      INNER JOIN hashtags h ON h.id = u.hashtag_id
      WHERE h.blocked_at IS NULL
        AND ${tagNotFeedExcludedLemmaSql(sql`h.tag`)}
        AND u.created_at >= ${baselineStart}
        AND u.created_at <= ${nowSec}
      GROUP BY h.id, h.tag
    `);

    return rows.map((r) => ({
      tagId: r.tag_id,
      tag: r.tag,
      recentAuthors: Number(r.recent_authors) || 0,
      baselineAuthors: Number(r.baseline_authors) || 0,
    }));
  }

  async replaceGeneration(
    rows: HashtagTrendingRow[],
    now: Date,
  ): Promise<number | null> {
    if (rows.length === 0) return null;

    const [maxRow] = await this.db
      .select({ generation: hashtagTrending.generation })
      .from(hashtagTrending)
      .orderBy(desc(hashtagTrending.generation))
      .limit(1);

    if (maxRow) {
      const current = await this.db
        .select({
          hashtagId: hashtagTrending.hashtagId,
          tag: hashtagTrending.tag,
          score: hashtagTrending.score,
          recentAuthors: hashtagTrending.recentAuthors,
        })
        .from(hashtagTrending)
        .where(eq(hashtagTrending.generation, maxRow.generation));
      if (
        hashtagTrendingSnapshotKey(current) ===
        hashtagTrendingSnapshotKey(rows)
      ) {
        // Snapshot sama → jangan INSERT/DELETE generation (single-writer).
        return maxRow.generation;
      }
    }

    const generation = Math.floor(now.getTime() / 1000);
    await this.db
      .insert(hashtagTrending)
      .values(
        rows.map((r) => ({
          generation,
          hashtagId: r.hashtagId,
          tag: r.tag,
          score: r.score,
          recentAuthors: r.recentAuthors,
          computedAt: now,
        })),
      )
      .onConflictDoNothing();

    await this.db.run(sql`
      DELETE FROM hashtag_trending WHERE generation < (
        SELECT min(g) FROM (
          SELECT DISTINCT generation AS g
          FROM hashtag_trending
          ORDER BY g DESC
          LIMIT 2
        )
      )
    `);
    return generation;
  }

  async listActive(limit: number): Promise<HashtagTrendingListItem[]> {
    if (limit <= 0) return [];
    const rows = await this.db.all<ListRow>(sql`
      SELECT ht.tag AS tag, ht.recent_authors AS recent_authors
      FROM hashtag_trending ht
      INNER JOIN hashtags h ON h.id = ht.hashtag_id
      WHERE ht.generation = (SELECT max(generation) FROM hashtag_trending)
        AND h.blocked_at IS NULL
        AND ${tagNotFeedExcludedLemmaSql(sql`h.tag`)}
      ORDER BY ht.score DESC, ht.tag ASC
      LIMIT ${limit}
    `);
    return rows.map((r) => ({
      tag: r.tag,
      recentAuthors: Number(r.recent_authors) || 0,
    }));
  }
}
