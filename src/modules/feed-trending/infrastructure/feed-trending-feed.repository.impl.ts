import { and, desc, eq, isNull, sql, type SQLWrapper } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/sqlite-core';
import {
  articles,
  bekesah,
  cuisines,
  events,
  feedTrending,
  karyas,
  pantuns,
  places,
  tuturAdatEntries,
  usahas,
  words,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mapSqliteTimestamp } from '@/shared/database/drizzle/sqlite-timestamp';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import { stripMarkdown } from '@/shared/markdown/markdown.utils';
import { TOP_PER_TYPE } from '../domain/feed-trending-score';
import type {
  FeedTrendingFeedRepository,
  TrendingFeedRow,
} from '../domain/feed-trending-feed.repository';

/** 10 tipe × TOP_PER_TYPE - cukup untuk satu generation penuh (api#142 #2). */
const READ_LIMIT = TOP_PER_TYPE * 10;

type UnionRow = {
  generation: number;
  entityType: string;
  entityId: string;
  reason: TrendingFeedRow['reason'];
  score: number;
  computedAt: Date;
  title: string | null;
  slug: string | null;
  createdAt: Date | null;
  previewImageUrl: string | null;
};

/**
 * Read-path FYP: satu statement `UNION ALL` per tipe entitas (INNER JOIN
 * hanya tipe itu), bukan 9 LEFT JOIN pada tiap baris snapshot - api#142 #2.
 * Wire/visibilitas sama: published + exclude-self + kill switch + acara belum lewat.
 */
export class FeedTrendingFeedRepositoryImpl implements FeedTrendingFeedRepository {
  constructor(private readonly db: AppDatabase) {}

  async listVisible(opts: {
    generation?: number;
    excludeUserId?: string;
    now?: Date;
  }): Promise<TrendingFeedRow[]> {
    const { generation, excludeUserId } = opts;
    const nowSec = Math.floor((opts.now ?? new Date()).getTime() / 1000);

    const generationMatch =
      generation === undefined
        ? sql`${feedTrending.generation} = (select max(generation) from feed_trending)`
        : sql`${feedTrending.generation} = coalesce(
            (select generation from feed_trending where generation = ${generation} limit 1),
            (select max(generation) from feed_trending))`;

    const enabled = sql`coalesce((select value from app_settings where key = 'fyp_enabled'), 'true') <> 'false'`;

    const base = (entityType: string) =>
      and(eq(feedTrending.entityType, entityType), generationMatch, enabled);

    const notAuthor = (authorCol: SQLWrapper) =>
      excludeUserId
        ? sql`(${authorCol} is null or ${authorCol} <> ${excludeUserId})`
        : undefined;

    // Bentuk kolom seragam supaya UNION ALL lolos type-check Drizzle.
    const cols = {
      generation: feedTrending.generation,
      entityType: feedTrending.entityType,
      entityId: feedTrending.entityId,
      reason: feedTrending.reason,
      score: feedTrending.score,
      computedAt: feedTrending.computedAt,
    };

    const wordBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${words.lemma}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`null`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${words.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`null`.mapWith((v) => v as string | null),
      })
      .from(feedTrending)
      .innerJoin(
        words,
        and(
          eq(words.id, feedTrending.entityId),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          ...feedExcludedUsageLabelClauses(),
        ),
      )
      .where(and(base('word'), notAuthor(words.createdBy)));

    const placeBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${places.name}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${places.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${places.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`(
          select pi.url from place_images pi
          where pi.place_id = ${places.id} and pi.hidden_at is null
          order by pi.is_main desc, pi.sort_order asc limit 1)`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        places,
        and(
          eq(places.id, feedTrending.entityId),
          eq(places.status, 'published'),
          isNull(places.deletedAt),
        ),
      )
      .where(and(base('place'), notAuthor(places.authorId)));

    const cuisineBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${cuisines.name}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${cuisines.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${cuisines.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`json_extract(${cuisines.imagesJson}, '$[0].url')`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        cuisines,
        and(
          eq(cuisines.id, feedTrending.entityId),
          eq(cuisines.publishStatus, 'published'),
          isNull(cuisines.deletedAt),
        ),
      )
      .where(and(base('cuisine'), notAuthor(cuisines.authorId)));

    const karyaBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${karyas.title}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${karyas.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${karyas.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`${karyas.coverUrl}`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        karyas,
        and(
          eq(karyas.id, feedTrending.entityId),
          eq(karyas.publishStatus, 'published'),
          isNull(karyas.deletedAt),
        ),
      )
      .where(and(base('karya'), notAuthor(karyas.authorId)));

    const usahaBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${usahas.name}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${usahas.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${usahas.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`${usahas.coverUrl}`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        usahas,
        and(
          eq(usahas.id, feedTrending.entityId),
          eq(usahas.publishStatus, 'published'),
          isNull(usahas.deletedAt),
        ),
      )
      .where(and(base('usaha'), notAuthor(usahas.authorId)));

    const articleBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${articles.title}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${articles.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${articles.publishedAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`${articles.coverUrl}`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        articles,
        and(
          eq(articles.id, feedTrending.entityId),
          eq(articles.status, 'published'),
          isNull(articles.deletedAt),
        ),
      )
      .where(and(base('article'), notAuthor(articles.authorUserId)));

    const eventBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${events.name}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${events.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${events.publishedAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`json_extract(${events.posterUrls}, '$[0]')`.mapWith(
          (v) => v as string | null,
        ),
      })
      .from(feedTrending)
      .innerJoin(
        events,
        and(
          eq(events.id, feedTrending.entityId),
          eq(events.status, 'published'),
          isNull(events.deletedAt),
          isNull(events.cancelledAt),
          sql`coalesce(${events.endsAt}, ${events.startsAt}) >= ${nowSec}`,
        ),
      )
      .where(and(base('event'), notAuthor(events.authorId)));

    const pantunBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`json_extract(${pantuns.lines}, '$[0]')`.mapWith(
          (v) => v as string | null,
        ),
        slug: sql<string | null>`${pantuns.id}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${pantuns.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`null`.mapWith((v) => v as string | null),
      })
      .from(feedTrending)
      .innerJoin(
        pantuns,
        and(eq(pantuns.id, feedTrending.entityId), eq(pantuns.status, 'published')),
      )
      .where(and(base('pantun'), notAuthor(pantuns.userId)));

    const tuturBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${tuturAdatEntries.title}`.mapWith((v) => v as string | null),
        slug: sql<string | null>`${tuturAdatEntries.slug}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${tuturAdatEntries.publishedAt}`.mapWith(
          mapSqliteTimestamp,
        ),
        previewImageUrl: sql<string | null>`null`.mapWith((v) => v as string | null),
      })
      .from(feedTrending)
      .innerJoin(
        tuturAdatEntries,
        and(
          eq(tuturAdatEntries.id, feedTrending.entityId),
          eq(tuturAdatEntries.status, 'published'),
          isNull(tuturAdatEntries.deletedAt),
        ),
      )
      .where(and(base('tutur_adat'), notAuthor(tuturAdatEntries.createdBy)));

    const bekesahBranch = this.db
      .select({
        ...cols,
        title: sql<string | null>`${bekesah.bodyMarkdown}`.mapWith(
          (v) => v as string | null,
        ),
        slug: sql<string | null>`${bekesah.id}`.mapWith((v) => v as string | null),
        createdAt: sql<Date | null>`${bekesah.createdAt}`.mapWith(mapSqliteTimestamp),
        previewImageUrl: sql<string | null>`null`.mapWith((v) => v as string | null),
      })
      .from(feedTrending)
      .innerJoin(
        bekesah,
        and(
          eq(bekesah.id, feedTrending.entityId),
          eq(bekesah.status, 'published'),
          isNull(bekesah.repostOfId),
        ),
      )
      .where(and(base('bekesah'), notAuthor(bekesah.userId)));

    const rows = (await unionAll(
      wordBranch,
      placeBranch,
      cuisineBranch,
      karyaBranch,
      usahaBranch,
      articleBranch,
      eventBranch,
      pantunBranch,
      tuturBranch,
      bekesahBranch,
    )
      .orderBy(desc(sql`score`), sql`entity_id`)
      .limit(READ_LIMIT)) as UnionRow[];

    const out: TrendingFeedRow[] = [];
    for (const r of rows) {
      if (!r.title) continue;
      const entityType = r.entityType as TrendingFeedRow['entityType'];
      // pantun: slug = id; word: slug null; lain: wajib slug
      if (entityType === 'word') {
        out.push({
          generation: r.generation,
          entityType: 'word',
          entityId: r.entityId,
          reason: r.reason,
          score: r.score,
          computedAt: r.computedAt,
          title: r.title,
          slug: null,
          createdAt: r.createdAt ?? new Date(0),
          previewImageUrl: null,
        });
        continue;
      }
      if (entityType === 'pantun') {
        if (!r.slug) continue;
        out.push({
          generation: r.generation,
          entityType: 'pantun',
          entityId: r.entityId,
          reason: r.reason,
          score: r.score,
          computedAt: r.computedAt,
          title: r.title,
          slug: r.slug,
          createdAt: r.createdAt ?? new Date(0),
          previewImageUrl: null,
        });
        continue;
      }
      if (entityType === 'bekesah') {
        if (!r.slug) continue;
        const title = stripMarkdown(r.title ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80);
        if (!title) continue;
        out.push({
          generation: r.generation,
          entityType: 'bekesah',
          entityId: r.entityId,
          reason: r.reason,
          score: r.score,
          computedAt: r.computedAt,
          title,
          slug: r.slug,
          createdAt: r.createdAt ?? new Date(0),
          previewImageUrl: null,
        });
        continue;
      }
      if (!r.slug) continue;
      out.push({
        generation: r.generation,
        entityType,
        entityId: r.entityId,
        reason: r.reason,
        score: r.score,
        computedAt: r.computedAt,
        title: r.title,
        slug: r.slug,
        createdAt: r.createdAt ?? new Date(0),
        previewImageUrl: r.previewImageUrl ?? null,
      });
    }
    return out;
  }
}
