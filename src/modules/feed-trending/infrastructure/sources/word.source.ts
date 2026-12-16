import { and, countDistinct, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { comments, wordViews, words } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Kata (kamus): `word_views` + komentar kata published. */
export class WordTrendingSource implements FeedTrendingSource {
  readonly entityType = 'word';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const yesterday = searchDayWib(new Date(now.getTime() - MS_DAY));
    const from = searchDayWib(new Date(now.getTime() - 7 * MS_DAY));
    const since = new Date(now.getTime() - MS_DAY);
    const publishedWord = and(
      eq(words.status, 'published'),
      isNull(words.deletedAt),
      ...feedExcludedUsageLabelClauses(),
    );

    const recent = sql<number>`sum(case when ${wordViews.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const baseline = sql<number>`sum(case when ${wordViews.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);

    const views = await this.db
      .select({ entityId: wordViews.wordId, recent, baseline })
      .from(wordViews)
      .innerJoin(words, eq(words.id, wordViews.wordId))
      .where(and(gte(wordViews.day, from), publishedWord))
      .groupBy(wordViews.wordId)
      .orderBy(desc(recent))
      .limit(CANDIDATE_LIMIT);

    // H9: komentar published, penulis unik, bukan pembuat kata.
    const commenters = await this.db
      .select({
        entityId: comments.wordId,
        commenters: countDistinct(comments.userId).mapWith(Number),
      })
      .from(comments)
      .innerJoin(words, eq(words.id, comments.wordId))
      .where(
        and(
          eq(comments.status, 'published'),
          isNull(comments.deletedAt),
          gte(comments.createdAt, since),
          or(isNull(words.createdBy), ne(comments.userId, words.createdBy)),
          publishedWord,
        ),
      )
      .groupBy(comments.wordId)
      .orderBy(desc(countDistinct(comments.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals(views, commenters);
  }
}
