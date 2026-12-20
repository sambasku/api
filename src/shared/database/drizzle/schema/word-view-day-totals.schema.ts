import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  index,
} from 'drizzle-orm/sqlite-core';
import { words } from './words.schema';

/**
 * Rollup harian unik viewers per lemma (api#142 / high-read hot-topics).
 *
 * Satu baris per (word_id, day) = COUNT baris `word_views` hari itu.
 * Diisi trigger AFTER INSERT pada `word_views` + backfill migrasi.
 * Hot-topics `listViewed` agregat dari sini (bukan scan tiap viewer_key).
 */
export const wordViewDayTotals = sqliteTable(
  'word_view_day_totals',
  {
    wordId: text('word_id')
      .notNull()
      .references(() => words.id),
    day: text('day').notNull(), // 'YYYY-MM-DD' WIB
    viewers: integer('viewers').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.wordId, t.day] }),
    index('word_view_day_totals_day_idx').on(t.day),
  ],
);
