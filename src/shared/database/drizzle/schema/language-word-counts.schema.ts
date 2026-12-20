import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { languages } from './languages.schema';

/**
 * Rollup jumlah kata per bahasa (`deleted_at IS NULL`) untuk scarcity
 * leveling di `loadStats` (api#142). Mengganti subquery
 * `SELECT language_id, count(*) FROM words GROUP BY language_id` yang
 * memindai seluruh tabel words setiap buka profil.
 *
 * Diisi trigger pada `words` + backfill migrasi - angka identik COUNT live.
 */
export const languageWordCounts = sqliteTable('language_word_counts', {
  languageId: text('language_id')
    .primaryKey()
    .references(() => languages.id),
  wordCount: integer('word_count').notNull().default(0),
});
