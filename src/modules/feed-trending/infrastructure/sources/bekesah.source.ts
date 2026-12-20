import { and, countDistinct, desc, eq, gte, isNull, ne } from 'drizzle-orm';
import {
  bekesah,
  bekesahComments,
  bekesahReactions,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/**
 * Bekesah: tanpa views. Sinyal = komentar published (penulis unik 24 jam,
 * reason `commented`) + reaksi pada Bekesah (pemberi reaksi unik 2 hari,
 * reason `reacted`). Penulis Bekesah tidak dihitung. Repost polos tidak
 * ikut (hanya baris original: `repost_of_id` null).
 */
export class BekesahTrendingSource implements FeedTrendingSource {
  readonly entityType = 'bekesah';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const replySince = new Date(now.getTime() - MS_DAY);
    const reactSince = new Date(now.getTime() - 2 * MS_DAY);
    const visible = and(
      eq(bekesah.status, 'published'),
      isNull(bekesah.repostOfId),
    );

    const commenters = await this.db
      .select({
        entityId: bekesahComments.bekesahId,
        commenters: countDistinct(bekesahComments.userId).mapWith(Number),
      })
      .from(bekesahComments)
      .innerJoin(bekesah, eq(bekesah.id, bekesahComments.bekesahId))
      .where(
        and(
          eq(bekesahComments.status, 'published'),
          gte(bekesahComments.createdAt, replySince),
          ne(bekesahComments.userId, bekesah.userId),
          visible,
        ),
      )
      .groupBy(bekesahComments.bekesahId)
      .orderBy(desc(countDistinct(bekesahComments.userId)))
      .limit(CANDIDATE_LIMIT);

    const reactors = await this.db
      .select({
        entityId: bekesahReactions.targetId,
        reactors: countDistinct(bekesahReactions.userId).mapWith(Number),
      })
      .from(bekesahReactions)
      .innerJoin(bekesah, eq(bekesah.id, bekesahReactions.targetId))
      .where(
        and(
          eq(bekesahReactions.targetType, 'bekesah'),
          gte(bekesahReactions.createdAt, reactSince),
          ne(bekesahReactions.userId, bekesah.userId),
          visible,
        ),
      )
      .groupBy(bekesahReactions.targetId)
      .orderBy(desc(countDistinct(bekesahReactions.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals([], commenters, [], [], reactors);
  }
}
