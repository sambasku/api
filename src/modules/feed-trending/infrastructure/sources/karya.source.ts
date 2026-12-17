import { and, countDistinct, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { karyaComments, karyaViews, karyas } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Karya Musik/Film/Buku: `karya_views` + komentar karya published. */
export class KaryaTrendingSource implements FeedTrendingSource {
  readonly entityType = 'karya';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedKarya = and(eq(karyas.publishStatus, 'published'), isNull(karyas.deletedAt));

    const recent = sql<number>`sum(case when ${karyaViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${karyaViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: karyaViews.karyaId, recent, baseline })
      .from(karyaViews)
      .innerJoin(karyas, eq(karyas.id, karyaViews.karyaId))
      .where(and(gte(karyaViews.day, from), publishedKarya))
      .groupBy(karyaViews.karyaId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    const commenters = await this.db
      .select({
        entityId: karyaComments.karyaId,
        commenters: countDistinct(karyaComments.userId).mapWith(Number),
      })
      .from(karyaComments)
      .innerJoin(karyas, eq(karyas.id, karyaComments.karyaId))
      .where(
        and(
          eq(karyaComments.status, 'published'),
          isNull(karyaComments.deletedAt),
          gte(karyaComments.createdAt, since),
          or(isNull(karyas.authorId), ne(karyaComments.userId, karyas.authorId)),
          publishedKarya,
        ),
      )
      .groupBy(karyaComments.karyaId)
      .orderBy(desc(countDistinct(karyaComments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
