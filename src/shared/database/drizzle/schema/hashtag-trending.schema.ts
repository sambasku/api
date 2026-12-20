import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

/**
 * Snapshot tag "Sedang dibicarakan" (#508), ditulis job Dagu terpisah dari FYP.
 *
 * - `generation` = unix detik saat job jalan; aktif = max(generation).
 * - `tag` denormalisasi untuk read path tanpa JOIN ke `hashtags`.
 * - Simpan 2 generation terakhir (pola `feed_trending`).
 */
export const hashtagTrending = sqliteTable(
  'hashtag_trending',
  {
    generation: integer('generation').notNull(),
    hashtagId: text('hashtag_id').notNull(),
    tag: text('tag').notNull(),
    score: real('score').notNull(),
    recentAuthors: integer('recent_authors').notNull(),
    computedAt: integer('computed_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generation, t.hashtagId] }),
    index('hashtag_trending_gen_score_idx').on(t.generation, t.score),
  ],
);