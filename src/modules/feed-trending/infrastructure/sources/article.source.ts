import { and, countDistinct, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { articleComments, articleViews, articles } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Artikel ensiklopedia: `article_views` + komentar artikel published. */
export class ArticleTrendingSource implements FeedTrendingSource {
  readonly entityType = 'article';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedArticle = and(eq(articles.status, 'published'), isNull(articles.deletedAt));

    const recent = sql<number>`sum(case when ${articleViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${articleViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: articleViews.articleId, recent, baseline })
      .from(articleViews)
      .innerJoin(articles, eq(articles.id, articleViews.articleId))
      .where(and(gte(articleViews.day, from), publishedArticle))
      .groupBy(articleViews.articleId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    const commenters = await this.db
      .select({
        entityId: articleComments.articleId,
        commenters: countDistinct(articleComments.userId).mapWith(Number),
      })
      .from(articleComments)
      .innerJoin(articles, eq(articles.id, articleComments.articleId))
      .where(
        and(
          eq(articleComments.status, 'published'),
          isNull(articleComments.deletedAt),
          gte(articleComments.createdAt, since),
          or(isNull(articles.authorUserId), ne(articleComments.userId, articles.authorUserId)),
          publishedArticle,
        ),
      )
      .groupBy(articleComments.articleId)
      .orderBy(desc(countDistinct(articleComments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
