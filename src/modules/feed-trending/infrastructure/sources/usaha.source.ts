import { and, countDistinct, desc, eq, gte, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { usahaComments, usahaReports, usahaViews, usahas } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Usaha: `usaha_views` + komentar usaha published. */
export class UsahaTrendingSource implements FeedTrendingSource {
  readonly entityType = 'usaha';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedUsaha = and(
      eq(usahas.publishStatus, 'published'),
      isNull(usahas.deletedAt),
      // H10: laporan terbuka menahan promosi sampai moderator memutuskan.
      notExists(
        this.db
          .select({ one: sql`1` })
          .from(usahaReports)
          .where(and(eq(usahaReports.usahaId, usahas.id), eq(usahaReports.status, 'open'))),
      ),
    );

    const recent = sql<number>`sum(case when ${usahaViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${usahaViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: usahaViews.usahaId, recent, baseline })
      .from(usahaViews)
      .innerJoin(usahas, eq(usahas.id, usahaViews.usahaId))
      .where(and(gte(usahaViews.day, from), publishedUsaha))
      .groupBy(usahaViews.usahaId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    const commenters = await this.db
      .select({
        entityId: usahaComments.usahaId,
        commenters: countDistinct(usahaComments.userId).mapWith(Number),
      })
      .from(usahaComments)
      .innerJoin(usahas, eq(usahas.id, usahaComments.usahaId))
      .where(
        and(
          eq(usahaComments.status, 'published'),
          isNull(usahaComments.deletedAt),
          gte(usahaComments.createdAt, since),
          or(isNull(usahas.authorId), ne(usahaComments.userId, usahas.authorId)),
          publishedUsaha,
        ),
      )
      .groupBy(usahaComments.usahaId)
      .orderBy(desc(countDistinct(usahaComments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
