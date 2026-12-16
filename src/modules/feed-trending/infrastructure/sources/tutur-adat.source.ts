import { and, countDistinct, desc, eq, gte, isNull, ne } from 'drizzle-orm';
import { tuturAdatComments, tuturAdatEntries } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Tutur Adat: tanpa views; sinyal = penulis komentar published unik 24 jam. */
export class TuturAdatTrendingSource implements FeedTrendingSource {
  readonly entityType = 'tutur_adat';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const since = new Date(now.getTime() - MS_DAY);
    const commenters = await this.db
      .select({
        entityId: tuturAdatComments.entryId,
        commenters: countDistinct(tuturAdatComments.userId).mapWith(Number),
      })
      .from(tuturAdatComments)
      .innerJoin(tuturAdatEntries, eq(tuturAdatEntries.id, tuturAdatComments.entryId))
      .where(
        and(
          eq(tuturAdatComments.status, 'published'),
          isNull(tuturAdatComments.deletedAt),
          gte(tuturAdatComments.createdAt, since),
          ne(tuturAdatComments.userId, tuturAdatEntries.createdBy),
          eq(tuturAdatEntries.status, 'published'),
          isNull(tuturAdatEntries.deletedAt),
        ),
      )
      .groupBy(tuturAdatComments.entryId)
      .orderBy(desc(countDistinct(tuturAdatComments.userId)))
      .limit(CANDIDATE_LIMIT);
    return mergeSignals([], commenters);
  }
}
