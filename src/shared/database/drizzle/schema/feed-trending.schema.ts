import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

export const FEED_TRENDING_REASONS = ['viewed', 'commented', 'searched', 'going', 'reacted'] as const;
export type FeedTrendingReason = (typeof FEED_TRENDING_REASONS)[number];

/**
 * Snapshot kandidat chip Rekomendasi (FYP, #472), ditulis job Dagu
 * (`pnpm sync:feed-trending`) - bukan Worker cron.
 *
 * - `generation` = unix detik saat job jalan. Generation aktif =
 *   `max(generation)`; 2 generation terakhir disimpan supaya cursor
 *   yang sedang berjalan tidak putus saat generation baru terbit.
 * - Hanya id + skor. Judul, slug, gambar, dan visibilitas dibaca read-time
 *   lewat JOIN (item yang di-unpublish tidak tampil walau snapshot basi).
 * - `score` = percentile 0..1 di dalam (entity_type, reason).
 */
export const feedTrending = sqliteTable(
  'feed_trending',
  {
    generation: integer('generation').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    reason: text('reason', { enum: FEED_TRENDING_REASONS }).notNull(),
    score: real('score').notNull(),
    computedAt: integer('computed_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generation, t.entityType, t.entityId] }),
    index('feed_trending_gen_score_idx').on(t.generation, t.score),
  ],
);
