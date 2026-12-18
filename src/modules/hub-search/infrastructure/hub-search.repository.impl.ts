import { and, asc, isNull, like, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { hashtags } from '@/shared/database/drizzle/schema/hashtags.schema';
import { tagNotFeedExcludedLemmaSql } from '@/modules/hashtag/domain/hashtag-moderation-sql';
import { escapeLikePattern } from '../domain/normalize-hub-query';
import type {
  HubContentHit,
  HubExploreHit,
  HubExploreSourceKind,
  HubHashtagHit,
  HubSearchRepository,
} from '../domain/hub-search.repository';

type ContentRow = {
  source_kind: string;
  id: string;
  preview: string | null;
  created_at: number | Date | null;
};

type ExploreRow = {
  source_kind: string;
  id: string;
  preview: string | null;
  slug: string | null;
  created_at: number | Date | null;
};

const CONTENT_KINDS = new Set(['jinye', 'chat', 'discussion']);

const EXPLORE_KINDS = new Set<string>([
  'komunitas',
  'acara',
  'kuliner',
  'usaha',
  'layanan',
  'pantun',
  'tutur_adat',
  'bekesah',
]);

/** FTS5 trigram butuh ≥3 karakter; lebih pendek jatuh ke LIKE (pola pantun/word). */
const FTS_MIN_LEN = 3;

function toCreatedAt(raw: number | Date | null | undefined): Date {
  if (raw instanceof Date) return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Drizzle timestamp mode may already be ms; libsql raw often seconds.
    return new Date(raw > 1e12 ? raw : raw * 1000);
  }
  return new Date(0);
}

/** MATCH literal trigram; kutip dihapus (term user). */
function ftsMatch(needle: string): string | null {
  const term = needle.trim().replaceAll('"', '');
  if (term.length < FTS_MIN_LEN) return null;
  return `"${term}"`;
}

export class HubSearchRepositoryImpl implements HubSearchRepository {
  constructor(private readonly db: AppDatabase) {}

  async searchHashtags(prefix: string, limit: number): Promise<HubHashtagHit[]> {
    if (!prefix || limit <= 0) return [];
    const rows = await this.db
      .select({ id: hashtags.id, tag: hashtags.tag })
      .from(hashtags)
      .where(
        and(
          isNull(hashtags.blockedAt),
          like(hashtags.tag, `${prefix}%`),
          tagNotFeedExcludedLemmaSql(sql`${hashtags.tag}`),
        ),
      )
      .orderBy(asc(hashtags.tag))
      .limit(limit);
    return rows.map((r) => ({ id: r.id, tag: r.tag }));
  }

  /**
   * Satu execute: UNION ALL 3 sumber sosial (jinye/chat/discussion).
   * Term ≥3: FTS trigram `hub_content_search_fts` (api#142 #4).
   * Term pendek: LIKE ESCAPE (trigram tidak mengindeks).
   * Pantun pindah ke kind `explore`.
   */
  async searchContent(needle: string, limit: number): Promise<HubContentHit[]> {
    if (!needle.trim() || limit <= 0) return [];
    const trimmed = needle.trim();
    const perKind = Math.max(1, Math.min(limit, 20));
    const match = ftsMatch(trimmed);

    const rows = match
      ? await this.searchContentFts(match, perKind, limit)
      : await this.searchContentLike(trimmed, perKind, limit);

    const out: HubContentHit[] = [];
    for (const r of rows) {
      if (!CONTENT_KINDS.has(r.source_kind)) continue;
      out.push({
        sourceKind: r.source_kind as HubContentHit['sourceKind'],
        id: r.id,
        preview: (r.preview ?? '').slice(0, 120),
        createdAt: toCreatedAt(r.created_at),
      });
    }
    return out;
  }

  /**
   * Satu execute: UNION ALL 8 domain eksplorasi.
   * Domain FTS (pantun/tutur_adat/layanan) pakai MATCH bila term ≥3;
   * sisanya + term pendek: LIKE ESCAPE pada kolom nama/body.
   */
  async searchExplore(needle: string, limit: number): Promise<HubExploreHit[]> {
    if (!needle.trim() || limit <= 0) return [];
    const trimmed = needle.trim();
    const perKind = Math.max(1, Math.min(limit, 20));
    const match = ftsMatch(trimmed);

    const rows = match
      ? await this.searchExploreFts(match, trimmed, perKind, limit)
      : await this.searchExploreLike(trimmed, perKind, limit);

    const out: HubExploreHit[] = [];
    for (const r of rows) {
      if (!EXPLORE_KINDS.has(r.source_kind)) continue;
      out.push({
        sourceKind: r.source_kind as HubExploreSourceKind,
        id: r.id,
        preview: (r.preview ?? '').slice(0, 120),
        slug: r.slug?.trim() ? r.slug.trim() : null,
        createdAt: toCreatedAt(r.created_at),
      });
    }
    return out;
  }

  private searchContentFts(match: string, perKind: number, limit: number) {
    // FTS = filter id; urut created_at DESC sama wire LIKE lama (bukan bm25).
    return this.db.all<ContentRow>(sql`
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'jinye' AS source_kind, j.id,
          substr(j.body, 1, 120) AS preview, j.created_at
        FROM jinye j
        INNER JOIN (
          SELECT owner_id FROM hub_content_search_fts
          WHERE hub_content_search_fts MATCH ${match}
            AND source_kind = 'jinye'
        ) h ON h.owner_id = j.id
        WHERE j.status = 'published'
        ORDER BY j.created_at DESC, j.id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'chat' AS source_kind, c.id,
          substr(COALESCE(c.body, ''), 1, 120) AS preview, c.created_at
        FROM chat_messages c
        INNER JOIN (
          SELECT owner_id FROM hub_content_search_fts
          WHERE hub_content_search_fts MATCH ${match}
            AND source_kind = 'chat'
        ) h ON h.owner_id = c.id
        WHERE c.deleted_at IS NULL AND c.kind = 'text'
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'discussion' AS source_kind, d.id,
          substr(COALESCE(d.body, ''), 1, 120) AS preview, d.created_at
        FROM discussions d
        INNER JOIN (
          SELECT owner_id FROM hub_content_search_fts
          WHERE hub_content_search_fts MATCH ${match}
            AND source_kind = 'discussion'
        ) h ON h.owner_id = d.id
        WHERE d.status = 'published'
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT ${perKind}
      )
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
  }

  private searchContentLike(needle: string, perKind: number, limit: number) {
    const pattern = `%${escapeLikePattern(needle)}%`;
    return this.db.all<ContentRow>(sql`
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'jinye' AS source_kind, id,
          substr(body, 1, 120) AS preview, created_at
        FROM jinye
        WHERE status = 'published' AND body LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'chat' AS source_kind, id,
          substr(COALESCE(body, ''), 1, 120) AS preview, created_at
        FROM chat_messages
        WHERE deleted_at IS NULL AND kind = 'text'
          AND body LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, created_at FROM (
        SELECT 'discussion' AS source_kind, id,
          substr(COALESCE(body, ''), 1, 120) AS preview, created_at
        FROM discussions
        WHERE status = 'published'
          AND body LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
  }

  private searchExploreFts(
    match: string,
    needle: string,
    perKind: number,
    limit: number,
  ) {
    const pattern = `%${escapeLikePattern(needle)}%`;
    return this.db.all<ExploreRow>(sql`
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'komunitas' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM community_orgs
        WHERE status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR description LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'acara' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM events
        WHERE deleted_at IS NULL AND status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'kuliner' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM cuisines
        WHERE deleted_at IS NULL AND publish_status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'usaha' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM usahas
        WHERE deleted_at IS NULL AND publish_status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'layanan' AS source_kind, l.id,
          substr(l.name, 1, 120) AS preview, l.slug, l.created_at
        FROM layanans l
        INNER JOIN (
          SELECT owner_id FROM layanans_search_fts
          WHERE layanans_search_fts MATCH ${match}
        ) h ON h.owner_id = l.id
        WHERE l.publish_status = 'published'
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'pantun' AS source_kind, p.id,
          substr(CAST(p.lines AS TEXT), 1, 120) AS preview,
          CAST(NULL AS TEXT) AS slug, p.created_at
        FROM pantuns p
        INNER JOIN (
          SELECT DISTINCT owner_id FROM pantuns_search_fts
          WHERE pantuns_search_fts MATCH ${match}
            AND owner_table = 'pantun'
        ) h ON h.owner_id = p.id
        WHERE p.status = 'published'
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'tutur_adat' AS source_kind, e.id,
          substr(e.title, 1, 120) AS preview, e.slug, e.created_at
        FROM tutur_adat_entries e
        INNER JOIN (
          SELECT owner_id FROM tutur_adat_entries_search_fts
          WHERE tutur_adat_entries_search_fts MATCH ${match}
        ) h ON h.owner_id = e.id
        WHERE e.status = 'published' AND e.deleted_at IS NULL
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'bekesah' AS source_kind, id,
          substr(body_markdown, 1, 120) AS preview,
          CAST(NULL AS TEXT) AS slug, created_at
        FROM bekesah
        WHERE status = 'published'
          AND body_markdown LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
  }

  private searchExploreLike(needle: string, perKind: number, limit: number) {
    const pattern = `%${escapeLikePattern(needle)}%`;
    return this.db.all<ExploreRow>(sql`
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'komunitas' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM community_orgs
        WHERE status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR description LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'acara' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM events
        WHERE deleted_at IS NULL AND status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'kuliner' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM cuisines
        WHERE deleted_at IS NULL AND publish_status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'usaha' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM usahas
        WHERE deleted_at IS NULL AND publish_status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR slug LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'layanan' AS source_kind, id,
          substr(name, 1, 120) AS preview, slug, created_at
        FROM layanans
        WHERE publish_status = 'published'
          AND (name LIKE ${pattern} ESCAPE '\\'
            OR address_text LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'pantun' AS source_kind, id,
          substr(CAST(lines AS TEXT), 1, 120) AS preview,
          CAST(NULL AS TEXT) AS slug, created_at
        FROM pantuns
        WHERE status = 'published'
          AND CAST(lines AS TEXT) LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'tutur_adat' AS source_kind, id,
          substr(title, 1, 120) AS preview, slug, created_at
        FROM tutur_adat_entries
        WHERE status = 'published' AND deleted_at IS NULL
          AND (title LIKE ${pattern} ESCAPE '\\'
            OR body_text LIKE ${pattern} ESCAPE '\\')
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      UNION ALL
      SELECT source_kind, id, preview, slug, created_at FROM (
        SELECT 'bekesah' AS source_kind, id,
          substr(body_markdown, 1, 120) AS preview,
          CAST(NULL AS TEXT) AS slug, created_at
        FROM bekesah
        WHERE status = 'published'
          AND body_markdown LIKE ${pattern} ESCAPE '\\'
        ORDER BY created_at DESC, id DESC
        LIMIT ${perKind}
      )
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
  }
}
