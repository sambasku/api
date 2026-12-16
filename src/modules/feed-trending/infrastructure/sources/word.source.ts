import { and, countDistinct, desc, eq, gte, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { comments, votes, wordReports, wordSearchDaily, wordViews, words } from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import { MIN_DOWNVOTES_PENALTY, mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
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
      // H10: laporan terbuka (kata/gambar/makna) menahan promosi sampai moderator memutuskan.
      notExists(
        this.db
          .select({ one: sql`1` })
          .from(wordReports)
          .where(and(eq(wordReports.wordId, words.id), eq(wordReports.status, 'open'))),
      ),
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

    // Sinyal "dicari": tap hasil pencarian (word_search_daily), pola sama views.
    const searchRecent = sql<number>`sum(case when ${wordSearchDaily.day} >= ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const searchBaseline = sql<number>`sum(case when ${wordSearchDaily.day} < ${yesterday} then 1 else 0 end)`.mapWith(Number);
    const searches = await this.db
      .select({ entityId: wordSearchDaily.wordId, recent: searchRecent, baseline: searchBaseline })
      .from(wordSearchDaily)
      .innerJoin(words, eq(words.id, wordSearchDaily.wordId))
      .where(and(gte(wordSearchDaily.day, from), publishedWord))
      .groupBy(wordSearchDaily.wordId)
      .orderBy(desc(searchRecent))
      .limit(CANDIDATE_LIMIT);

    // Penalti kualitas: kata yang divote "perlu dicek ulang" lebih banyak dari "sudah pas"
    // tidak dipromosikan. Satu query agregat (votes_target_idx), difilter di memori.
    const down = sql<number>`sum(case when ${votes.value} = -1 then 1 else 0 end)`.mapWith(Number);
    const up = sql<number>`sum(case when ${votes.value} = 1 then 1 else 0 end)`.mapWith(Number);
    const flagged = await this.db
      .select({ entityId: votes.entityId })
      .from(votes)
      .where(eq(votes.entityType, 'word'))
      .groupBy(votes.entityId)
      .having(sql`${down} >= ${MIN_DOWNVOTES_PENALTY} and ${down} > ${up}`);
    const flaggedIds = new Set(flagged.map((f) => f.entityId));

    return mergeSignals(views, commenters, searches).filter((c) => !flaggedIds.has(c.entityId));
  }
}
