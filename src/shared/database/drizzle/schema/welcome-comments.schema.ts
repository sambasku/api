import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

export const WELCOME_COMMENT_STATUSES = [
  'published',
  'taken_down',
  'deleted_by_author',
] as const;
export type WelcomeCommentStatus = (typeof WELCOME_COMMENT_STATUSES)[number];

/**
 * Sapaan di feed welcome (`user_joined`). Post-moderation:
 * create -> published; admin takedown; penulis hapus sendiri.
 * Host = user yang bergabung (1 thread / user). Tanpa audio/foto v1.
 */
export const welcomeComments = sqliteTable(
  'welcome_comments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    /** Pemilik welcome = user yang baru bergabung. */
    joinedUserId: text('joined_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** null = komentar utama; non-null = balasan (parent harus top-level). */
    parentId: text('parent_id'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull(),
    /** Teks asli sebelum blocklist; null jika tidak disensor. */
    bodyOriginal: text('body_original'),
    /** Slug katalog stickers; null = bukan pesan stiker. */
    stickerId: text('sticker_id'),
    status: text('status', { enum: WELCOME_COMMENT_STATUSES })
      .notNull()
      .default('published'),
    reviewedBy: text('reviewed_by').references(() => users.id),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('welcome_comments_joined_status_idx').on(
      t.joinedUserId,
      t.status,
      t.id,
    ),
    index('welcome_comments_joined_parent_idx').on(
      t.joinedUserId,
      t.parentId,
      t.id,
    ),
    index('welcome_comments_parent_created_idx').on(
      t.parentId,
      t.createdAt,
      t.id,
    ),
    index('welcome_comments_user_status_idx').on(t.userId, t.status, t.id),
  ],
);

/** Snapshot body komentar tayang sebelum setiap edit (cap 50 di use case). */
export const welcomeCommentRevisions = sqliteTable(
  'welcome_comment_revisions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    commentId: text('comment_id')
      .notNull()
      .references(() => welcomeComments.id, { onDelete: 'cascade' }),
    editorId: text('editor_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('welcome_comment_revisions_comment_idx').on(
      t.commentId,
      t.createdAt,
    ),
  ],
);
