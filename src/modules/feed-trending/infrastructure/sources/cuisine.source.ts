import { and, countDistinct, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { cuisineComments, cuisineViews, cuisines } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Kuliner: `cuisine_views` + komentar kuliner published. */
export class CuisineTrendingSource implements FeedTrendingSource {
  readonly entityType = 'cuisine';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedCuisine = and(eq(cuisines.publishStatus, 'published'), isNull(cuisines.deletedAt));

    const recent = sql<number>`sum(case when ${cuisineViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${cuisineViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: cuisineViews.cuisineId, recent, baseline })
      .from(cuisineViews)
      .innerJoin(cuisines, eq(cuisines.id, cuisineViews.cuisineId))
      .where(and(gte(cuisineViews.day, from), publishedCuisine))
      .groupBy(cuisineViews.cuisineId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    const commenters = await this.db
      .select({
        entityId: cuisineComments.cuisineId,
        commenters: countDistinct(cuisineComments.userId).mapWith(Number),
      })
      .from(cuisineComments)
      .innerJoin(cuisines, eq(cuisines.id, cuisineComments.cuisineId))
      .where(
        and(
          eq(cuisineComments.status, 'published'),
          isNull(cuisineComments.deletedAt),
          gte(cuisineComments.createdAt, since),
          or(isNull(cuisines.authorId), ne(cuisineComments.userId, cuisines.authorId)),
          publishedCuisine,
        ),
      )
      .groupBy(cuisineComments.cuisineId)
      .orderBy(desc(countDistinct(cuisineComments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
