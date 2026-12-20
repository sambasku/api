import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

export const BEKESAH_STATUSES = [
  'published',
  'deleted_by_author',
  'taken_down',
] as const;
export type BekesahStatus = (typeof BEKESAH_STATUSES)[number];

/**
 * Bekesah = cerita warga (markdown subset + lokasi). Post-moderation:
 * create langsung published. Feed following-only; profil publik terpisah.
 * `repost_of_id` disiapkan untuk Slice C (create v1 selalu null).
 */
export const bekesah = sqliteTable(
  'bekesah',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bodyMarkdown: text('body_markdown').notNull().default(''),
    /** Markdown sebelum blocklist, bila berbeda. */
    bodyOriginal: text('body_original'),
    status: text('status', { enum: BEKESAH_STATUSES })
      .notNull()
      .default('published'),
    /** Slice C: repost polos. Create v1 mengabaikan dan menyimpan null. */
    repostOfId: text('repost_of_id'),
    lat: real('lat'),
    lng: real('lng'),
    locationLabel: text('location_label'),
    commentCount: integer('comment_count').notNull().default(0),
    repostCount: integer('repost_count').notNull().default(0),
    reactionCount: integer('reaction_count').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('bekesah_user_created_idx').on(t.userId, t.createdAt, t.id),
    index('bekesah_status_created_idx').on(t.status, t.createdAt, t.id),
    uniqueIndex('bekesah_plain_repost_uidx')
      .on(t.userId, t.repostOfId)
      .where(sql`${t.repostOfId} is not null and ${t.status} = 'published'`),
  ],
);
