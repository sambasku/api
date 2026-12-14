import { or, sql, type SQL } from 'drizzle-orm';
import { words } from '@/shared/database/drizzle/schema';

/** Max id kategori multi dari query publik. */
export const PUBLIC_WORD_CATEGORIES_MAX = 20;

export type PublicMediaFilterFlags = {
  hasAudio?: boolean;
  hasImage?: boolean;
  hasExample?: boolean;
  hasPronunciation?: boolean;
};

export type PublicCategoryFilterInput = {
  /** Compat tunggal: id ULID atau nama (case-insensitive). */
  category?: string;
  /** Multi id (CSV sudah di-parse). Menang atas `category` bila non-kosong. */
  categories?: string[];
};

/**
 * Resolve kategori query: `categories` non-kosong mengalahkan `category`.
 */
export function resolvePublicCategoryFilter(
  input: PublicCategoryFilterInput,
): { categories?: string[]; category?: string } {
  const multi = (input.categories ?? [])
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  const deduped = [...new Set(multi)].slice(0, PUBLIC_WORD_CATEGORIES_MAX);
  if (deduped.length > 0) return { categories: deduped };
  const single = input.category?.trim();
  if (single) return { category: single };
  return {};
}

/** Parse CSV `categories=id1,id2` → array id (max 20, dedupe). */
export function parseCategoriesCsv(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return undefined;
  return [...new Set(parts)].slice(0, PUBLIC_WORD_CATEGORIES_MAX);
}

/**
 * EXISTS kategori: multi = OR antar id; tunggal = id atau nama (compat).
 */
export function publicCategoryExistsSql(
  filter: ReturnType<typeof resolvePublicCategoryFilter>,
): SQL | undefined {
  if (filter.categories && filter.categories.length > 0) {
    const ids = filter.categories;
    return sql`exists (
      select 1 from word_categories wc
      where wc.word_id = ${words.id}
        and wc.category_id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})
    )`;
  }
  if (filter.category) {
    return sql`exists (
      select 1 from word_categories wc
      inner join categories cg on cg.id = wc.category_id
      where wc.word_id = ${words.id}
        and (cg.id = ${filter.category} or lower(cg.name) = lower(${filter.category}))
    )`;
  }
  return undefined;
}

/**
 * Media enrichment OR: hanya flag `true` ikut. Omit/false = tidak filter.
 * Audio: lemma saja (`example_id` null). Status published + belum soft-delete.
 */
export function publicMediaEnrichmentSql(flags: PublicMediaFilterFlags): SQL | undefined {
  const parts: SQL[] = [];
  if (flags.hasAudio === true) {
    parts.push(sql`exists (
      select 1 from word_audios wa
      where wa.word_id = ${words.id}
        and wa.deleted_at is null
        and wa.status = 'published'
        and wa.example_id is null
    )`);
  }
  if (flags.hasImage === true) {
    parts.push(sql`exists (
      select 1 from word_images wi
      where wi.word_id = ${words.id}
        and wi.deleted_at is null
        and wi.status = 'published'
    )`);
  }
  if (flags.hasExample === true) {
    parts.push(sql`exists (
      select 1 from meanings m
      inner join examples e on e.meaning_id = m.id
      where m.word_id = ${words.id}
        and m.deleted_at is null
        and e.deleted_at is null
        and e.status = 'published'
    )`);
  }
  if (flags.hasPronunciation === true) {
    parts.push(sql`exists (
      select 1 from pronunciations p
      where p.word_id = ${words.id}
        and p.deleted_at is null
        and p.status = 'published'
    )`);
  }
  if (parts.length === 0) return undefined;
  if (parts.length === 1) return parts[0];
  return or(...parts);
}
