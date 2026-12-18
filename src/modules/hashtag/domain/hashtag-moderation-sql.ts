import { sql, type SQL } from 'drizzle-orm';
import { FEED_EXCLUDED_USAGE_LABELS } from '@/shared/constants/usage-labels';

/**
 * Tag tidak boleh trending/suggest jika lemma kamus yang sama berlabel
 * kasar/tabu/seksual/diskriminatif (selaras feed).
 *
 * `tagColumnSql` = ekspresi SQL kolom tag ternormalisasi (mis. `h.tag`).
 */
export function tagNotFeedExcludedLemmaSql(tagColumnSql: SQL): SQL {
  const labelOr = sql.join(
    FEED_EXCLUDED_USAGE_LABELS.map(
      (label) => sql`w.usage_labels LIKE ${`%"${label}"%`}`,
    ),
    sql` OR `,
  );
  return sql`NOT EXISTS (
    SELECT 1 FROM words w
    WHERE lower(w.lemma) = ${tagColumnSql}
      AND w.deleted_at IS NULL
      AND (${labelOr})
  )`;
}
