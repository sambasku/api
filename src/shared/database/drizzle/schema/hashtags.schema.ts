import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';

/**
 * Tag hashtag ternormalisasi (a-z, max 50). Index #508 / hub #518.
 *
 * - `tag` unik setelah normalisasi parse.
 * - `blocked_at` set bila tag di blocklist (tidak trending / suggest).
 */
export const hashtags = sqliteTable(
  'hashtags',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    tag: text('tag').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    /** Author yang pertama kali memasukkan tag ini. Null pada baris lama. */
    createdBy: text('created_by'),
    blockedAt: integer('blocked_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('hashtags_tag_uidx').on(t.tag),
    index('hashtags_creator_created_idx').on(t.createdBy, t.createdAt),
  ],
);