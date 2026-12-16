import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { articles, cuisines, events, feedTrending, karyas, pantuns, places, tuturAdatEntries, usahas, words } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import type {
  FeedTrendingFeedRepository,
  TrendingFeedRow,
} from '../domain/feed-trending-feed.repository';

/** Item maksimum per generation yang dibaca (snapshot TOP_PER_TYPE x tipe). */
const READ_LIMIT = 400;

export class FeedTrendingFeedRepositoryImpl implements FeedTrendingFeedRepository {
  constructor(private readonly db: AppDatabase) {}

  async listVisible(opts: {
    generation?: number;
    excludeUserId?: string;
    now?: Date;
  }): Promise<TrendingFeedRow[]> {
    const { generation, excludeUserId } = opts;
    const nowSec = Math.floor((opts.now ?? new Date()).getTime() / 1000);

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
          or(isNull(cuisines.authorId), sql`${cuisines.authorId} <> ${excludeUserId}`),
          or(isNull(karyas.authorId), sql`${karyas.authorId} <> ${excludeUserId}`),
          or(isNull(usahas.authorId), sql`${usahas.authorId} <> ${excludeUserId}`),
          or(isNull(articles.authorUserId), sql`${articles.authorUserId} <> ${excludeUserId}`),
          or(isNull(events.authorId), sql`${events.authorId} <> ${excludeUserId}`),
          or(isNull(pantuns.userId), sql`${pantuns.userId} <> ${excludeUserId}`),
          or(isNull(tuturAdatEntries.createdBy), sql`${tuturAdatEntries.createdBy} <> ${excludeUserId}`),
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
        cuisineName: cuisines.name,
        cuisineSlug: cuisines.slug,
        cuisineCreatedAt: cuisines.createdAt,
        cuisineImage: sql<string | null>`json_extract(${cuisines.imagesJson}, '$[0].url')`,
        karyaTitle: karyas.title,
        karyaSlug: karyas.slug,
        karyaCreatedAt: karyas.createdAt,
        karyaCover: karyas.coverUrl,
        usahaName: usahas.name,
        usahaSlug: usahas.slug,
        usahaCreatedAt: usahas.createdAt,
        usahaCover: usahas.coverUrl,
        articleTitle: articles.title,
        articleSlug: articles.slug,
        articleCreatedAt: articles.publishedAt,
        articleCover: articles.coverUrl,
        eventName: events.name,
        eventSlug: events.slug,
        eventCreatedAt: events.publishedAt,
        pantunLine: sql<string | null>`json_extract(${pantuns.lines}, '$[0]')`,
        pantunId: pantuns.id,
        pantunCreatedAt: pantuns.createdAt,
        tuturTitle: tuturAdatEntries.title,
        tuturSlug: tuturAdatEntries.slug,
        tuturCreatedAt: tuturAdatEntries.publishedAt,
        eventPoster: sql<string | null>`json_extract(${events.posterUrls}, '$[0]')`,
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
      .leftJoin(
        cuisines,
        and(
          eq(feedTrending.entityType, 'cuisine'),
          eq(cuisines.id, feedTrending.entityId),
          eq(cuisines.publishStatus, 'published'),
          isNull(cuisines.deletedAt),
        ),
      )
      .leftJoin(
        karyas,
        and(
          eq(feedTrending.entityType, 'karya'),
          eq(karyas.id, feedTrending.entityId),
          eq(karyas.publishStatus, 'published'),
          isNull(karyas.deletedAt),
        ),
      )
      .leftJoin(
        usahas,
        and(
          eq(feedTrending.entityType, 'usaha'),
          eq(usahas.id, feedTrending.entityId),
          eq(usahas.publishStatus, 'published'),
          isNull(usahas.deletedAt),
        ),
      )
      .leftJoin(
        articles,
        and(
          eq(feedTrending.entityType, 'article'),
          eq(articles.id, feedTrending.entityId),
          eq(articles.status, 'published'),
          isNull(articles.deletedAt),
        ),
      )
      .leftJoin(
        events,
        and(
          eq(feedTrending.entityType, 'event'),
          eq(events.id, feedTrending.entityId),
          eq(events.status, 'published'),
          isNull(events.deletedAt),
          isNull(events.cancelledAt),
          // Acara lewat dibuang read-time (snapshot bisa tertinggal sampai 15 menit).
          sql`coalesce(${events.endsAt}, ${events.startsAt}) >= ${nowSec}`,
        ),
      )
      .leftJoin(
        pantuns,
        and(
          eq(feedTrending.entityType, 'pantun'),
          eq(pantuns.id, feedTrending.entityId),
          eq(pantuns.status, 'published'),
        ),
      )
      .leftJoin(
        tuturAdatEntries,
        and(
          eq(feedTrending.entityType, 'tutur_adat'),
          eq(tuturAdatEntries.id, feedTrending.entityId),
          eq(tuturAdatEntries.status, 'published'),
          isNull(tuturAdatEntries.deletedAt),
        ),
      )
      .where(
        and(
          generationMatch,
          enabled,
          or(
            and(eq(feedTrending.entityType, 'word'), sql`${words.id} is not null`),
            and(eq(feedTrending.entityType, 'place'), sql`${places.id} is not null`),
            and(eq(feedTrending.entityType, 'cuisine'), sql`${cuisines.id} is not null`),
            and(eq(feedTrending.entityType, 'karya'), sql`${karyas.id} is not null`),
            and(eq(feedTrending.entityType, 'usaha'), sql`${usahas.id} is not null`),
            and(eq(feedTrending.entityType, 'article'), sql`${articles.id} is not null`),
            and(eq(feedTrending.entityType, 'event'), sql`${events.id} is not null`),
            and(eq(feedTrending.entityType, 'pantun'), sql`${pantuns.id} is not null`),
            and(eq(feedTrending.entityType, 'tutur_adat'), sql`${tuturAdatEntries.id} is not null`),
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
      } else if (r.entityType === 'cuisine' && r.cuisineName && r.cuisineSlug) {
        out.push({
          ...common,
          entityType: 'cuisine',
          title: r.cuisineName,
          slug: r.cuisineSlug,
          createdAt: r.cuisineCreatedAt ?? new Date(0),
          previewImageUrl: r.cuisineImage ?? null,
        });
      } else if (r.entityType === 'usaha' && r.usahaName && r.usahaSlug) {
        out.push({
          ...common,
          entityType: 'usaha',
          title: r.usahaName,
          slug: r.usahaSlug,
          createdAt: r.usahaCreatedAt ?? new Date(0),
          previewImageUrl: r.usahaCover ?? null,
        });
      } else if (r.entityType === 'article' && r.articleTitle && r.articleSlug) {
        out.push({
          ...common,
          entityType: 'article',
          title: r.articleTitle,
          slug: r.articleSlug,
          createdAt: r.articleCreatedAt ?? new Date(0),
          previewImageUrl: r.articleCover ?? null,
        });
      } else if (r.entityType === 'event' && r.eventName && r.eventSlug) {
        out.push({
          ...common,
          entityType: 'event',
          title: r.eventName,
          slug: r.eventSlug,
          createdAt: r.eventCreatedAt ?? new Date(0),
          previewImageUrl: r.eventPoster ?? null,
        });
      } else if (r.entityType === 'pantun' && r.pantunId && r.pantunLine) {
        out.push({
          ...common,
          entityType: 'pantun',
          title: r.pantunLine,
          slug: r.pantunId, // pantun dirujuk lewat id, bukan slug
          createdAt: r.pantunCreatedAt ?? new Date(0),
          previewImageUrl: null,
        });
      } else if (r.entityType === 'tutur_adat' && r.tuturTitle && r.tuturSlug) {
        out.push({
          ...common,
          entityType: 'tutur_adat',
          title: r.tuturTitle,
          slug: r.tuturSlug,
          createdAt: r.tuturCreatedAt ?? new Date(0),
          previewImageUrl: null,
        });
      } else if (r.entityType === 'karya' && r.karyaTitle && r.karyaSlug) {
        out.push({
          ...common,
          entityType: 'karya',
          title: r.karyaTitle,
          slug: r.karyaSlug,
          createdAt: r.karyaCreatedAt ?? new Date(0),
          previewImageUrl: r.karyaCover ?? null,
        });
      }
    }
    return out;
  }
}
