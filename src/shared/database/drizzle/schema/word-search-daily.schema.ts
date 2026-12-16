import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  index,
} from 'drizzle-orm/sqlite-core';
import { words } from './words.schema';

/**
 * Pencari unik yang membuka detail lemma dari hasil pencarian, per hari WIB
 * (sinyal "ramai dicari" FYP #472, docs/api/82-api-feed-trending.md).
 *
 * Pola sama `word_views`: satu baris per (word, hari WIB, viewer), PK tiga
 * kolom + ON CONFLICT DO NOTHING = 1 pencari / lemma / hari (tahan spam tap).
 */
export const wordSearchDaily = sqliteTable(
  'word_search_daily',
  {
    wordId: text('word_id')
      .notNull()
      .references(() => words.id),
    day: text('day').notNull(), // 'YYYY-MM-DD' WIB
    viewerKey: text('viewer_key').notNull(),
    /** Selalu 1 - jumlah = COUNT baris. */
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.wordId, t.day, t.viewerKey] }),
    index('word_search_daily_day_idx').on(t.day),
  ],
);
