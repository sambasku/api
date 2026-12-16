import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { feedTrending, places, words } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import type {
  FeedTrendingFeedRepository,
  TrendingFeedRow,
} from '../domain/feed-trending-feed.repository';

/** Item maksimum per generation yang dibaca (snapshot TOP_PER_TYPE x tipe). */
const READ_LIMIT = 200;

export class FeedTrendingFeedRepositoryImpl implements FeedTrendingFeedRepository {
  constructor(private readonly db: AppDatabase) {}

  async listVisible(opts: {
    generation?: number;
    excludeUserId?: string;
  }): Promise<TrendingFeedRow[]> {
    const { generation, excludeUserId } = opts;

    // Generation dari cursor; sudah di-prune -> terbaru (klien dedupe by id).
    const generationMatch =
      generation === undefined
        ? sql`${feedTrending.generation} = (select max(generation) from feed_trending)`
        : sql`${feedTrending.generation} = coalesce(
            (select generation from feed_trending where generation = ${generation} limit 1),
            (select max(generation) from feed_trending))`;

    // Kill switch: key absen = aktif; hanya 'false' yang mematikan.
    const enabled = sql`coalesce((select value from app_settings where key = 'fyp_enabled'), 'true') <> 'false'`;

    const notSelf = excludeUserId
      ? and(
          or(isNull(words.createdBy), sql`${words.createdBy} <> ${excludeUserId}`),
          or(isNull(places.authorId), sql`${places.authorId} <> ${excludeUserId}`),
        )
      : undefined;

    const rows = await this.db
      .select({
        generation: feedTrending.generation,
        entityType: feedTrending.entityType,
        entityId: feedTrending.entityId,
        reason: feedTrending.reason,
        score: feedTrending.score,
        computedAt: feedTrending.computedAt,
        lemma: words.lemma,
        wordCreatedAt: words.createdAt,
        placeName: places.name,
        placeSlug: places.slug,
        placeCreatedAt: places.createdAt,
        placeImage: sql<string | null>`(
          select pi.url from place_images pi
          where pi.place_id = ${places.id} and pi.hidden_at is null
          order by pi.is_main desc, pi.sort_order asc limit 1)`,
      })
      .from(feedTrending)
      .leftJoin(
        words,
        and(
          eq(feedTrending.entityType, 'word'),
          eq(words.id, feedTrending.entityId),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          ...feedExcludedUsageLabelClauses(),
        ),
      )
      .leftJoin(
        places,
        and(
          eq(feedTrending.entityType, 'place'),
          eq(places.id, feedTrending.entityId),
          eq(places.status, 'published'),
          isNull(places.deletedAt),
        ),
      )
      .where(
        and(
          generationMatch,
          enabled,
          or(
            and(eq(feedTrending.entityType, 'word'), sql`${words.id} is not null`),
            and(eq(feedTrending.entityType, 'place'), sql`${places.id} is not null`),
          ),
          notSelf,
        ),
      )
      .orderBy(desc(feedTrending.score), feedTrending.entityId)
      .limit(READ_LIMIT);

    const out: TrendingFeedRow[] = [];
    for (const r of rows) {
      const common = {
        generation: r.generation,
        entityId: r.entityId,
        reason: r.reason,
        score: r.score,
        computedAt: r.computedAt,
      };
      if (r.entityType === 'word' && r.lemma) {
        out.push({
          ...common,
          entityType: 'word',
          title: r.lemma,
          slug: null,
          createdAt: r.wordCreatedAt ?? new Date(0),
          previewImageUrl: null,
        });
      } else if (r.entityType === 'place' && r.placeName && r.placeSlug) {
        out.push({
          ...common,
          entityType: 'place',
          title: r.placeName,
          slug: r.placeSlug,
          createdAt: r.placeCreatedAt ?? new Date(0),
          previewImageUrl: r.placeImage ?? null,
        });
      }
    }
    return out;
  }
}
