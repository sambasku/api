import { and, countDistinct, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { placeComments, placeViews, places } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Wisata: `place_views` + komentar wisata published. */
export class PlaceTrendingSource implements FeedTrendingSource {
  readonly entityType = 'place';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedPlace = and(eq(places.status, 'published'), isNull(places.deletedAt));

    const recent = sql<number>`sum(case when ${placeViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${placeViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: placeViews.placeId, recent, baseline })
      .from(placeViews)
      .innerJoin(places, eq(places.id, placeViews.placeId))
      .where(and(gte(placeViews.day, from), publishedPlace))
      .groupBy(placeViews.placeId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    const commenters = await this.db
      .select({
        entityId: placeComments.placeId,
        commenters: countDistinct(placeComments.userId).mapWith(Number),
      })
      .from(placeComments)
      .innerJoin(places, eq(places.id, placeComments.placeId))
      .where(
        and(
          eq(placeComments.status, 'published'),
          isNull(placeComments.deletedAt),
          gte(placeComments.createdAt, since),
          or(isNull(places.authorId), ne(placeComments.userId, places.authorId)),
          publishedPlace,
        ),
      )
      .groupBy(placeComments.placeId)
      .orderBy(desc(countDistinct(placeComments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
