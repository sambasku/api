import { and, countDistinct, desc, eq, gte, ne, notExists, sql } from 'drizzle-orm';
import {
  pantunReactions,
  pantunReplies,
  pantunReports,
  pantuns,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/**
 * Pantun pembuka: tanpa views. Sinyal = balasan published (penulis unik 24 jam,
 * reason `commented`) + reaksi pada pantun pembuka (pemberi reaksi unik 2 hari,
 * reason `reacted`). Pembuat pantun tidak dihitung; pantun dengan laporan
 * terbuka ditahan (H10).
 */
export class PantunTrendingSource implements FeedTrendingSource {
  readonly entityType = 'pantun';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const replySince = new Date(now.getTime() - MS_DAY);
    const reactSince = new Date(now.getTime() - 2 * MS_DAY);
    const visible = and(
      eq(pantuns.status, 'published'),
      notExists(
        this.db
          .select({ one: sql`1` })
          .from(pantunReports)
          .where(
            and(
              eq(pantunReports.targetType, 'pantun'),
              eq(pantunReports.targetId, pantuns.id),
              eq(pantunReports.status, 'open'),
            ),
          ),
      ),
    );

    const repliers = await this.db
      .select({
        entityId: pantunReplies.parentId,
        commenters: countDistinct(pantunReplies.userId).mapWith(Number),
      })
      .from(pantunReplies)
      .innerJoin(pantuns, eq(pantuns.id, pantunReplies.parentId))
      .where(
        and(
          eq(pantunReplies.status, 'published'),
          gte(pantunReplies.createdAt, replySince),
          ne(pantunReplies.userId, pantuns.userId),
          visible,
        ),
      )
      .groupBy(pantunReplies.parentId)
      .orderBy(desc(countDistinct(pantunReplies.userId)))
      .limit(CANDIDATE_LIMIT);

    const reactors = await this.db
      .select({
        entityId: pantunReactions.targetId,
        reactors: countDistinct(pantunReactions.userId).mapWith(Number),
      })
      .from(pantunReactions)
      .innerJoin(pantuns, eq(pantuns.id, pantunReactions.targetId))
      .where(
        and(
          eq(pantunReactions.targetType, 'pantun'),
          gte(pantunReactions.createdAt, reactSince),
          ne(pantunReactions.userId, pantuns.userId),
          visible,
        ),
      )
      .groupBy(pantunReactions.targetId)
      .orderBy(desc(countDistinct(pantunReactions.userId)))
      .limit(CANDIDATE_LIMIT);

    return mergeSignals([], repliers, [], [], reactors);
  }
}
