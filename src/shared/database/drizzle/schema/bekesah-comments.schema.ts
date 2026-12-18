import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';
import { bekesah } from './bekesah.schema';

export const BEKESAH_COMMENT_STATUSES = [
  'published',
  'deleted_by_author',
  'taken_down',
] as const;
export type BekesahCommentStatus = (typeof BEKESAH_COMMENT_STATUSES)[number];

/** Komentar 1 tingkat, teks polos, pada Bekesah. Tanpa balasan beranak. */
export const bekesahComments = sqliteTable(
  'bekesah_comments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    bekesahId: text('bekesah_id')
      .notNull()
      .references(() => bekesah.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull().default(''),
    bodyOriginal: text('body_original'),
    status: text('status', { enum: BEKESAH_COMMENT_STATUSES })
      .notNull()
      .default('published'),
    takenDownBy: text('taken_down_by').references(() => users.id),
    takenDownAt: integer('taken_down_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('bekesah_comments_post_created_idx').on(t.bekesahId, t.createdAt, t.id),
    index('bekesah_comments_published_idx')
      .on(t.bekesahId, t.createdAt, t.id)
      .where(sql`${t.status} = 'published'`),
  ],
);
