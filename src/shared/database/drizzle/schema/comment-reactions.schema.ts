import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/** Same kinds as jinye_reactions / pantun_reactions. */
export const COMMENT_REACTION_KINDS = [
  'love',
  'haha',
  'wow',
  'sad',
  'support',
] as const;

export type CommentReactionKind = (typeof COMMENT_REACTION_KINDS)[number];

export const COMMENT_REACTION_TARGET_TYPES = [
  'comment',
  'article_comment',
  'jinye_comment',
  'place_comment',
  'usaha_comment',
  'cuisine_comment',
  'event_comment',
  'karya_comment',
  'photo_comment',
  'tutur_adat_comment',
] as const;

export type CommentReactionTargetType =
  (typeof COMMENT_REACTION_TARGET_TYPES)[number];

/**
 * Reaksi multi-jenis pada komentar lintas surface (#457).
 * Polymorphic target (preseden pantun_reactions) - tanpa FK ke tabel komentar.
 */
export const commentReactions = sqliteTable(
  'comment_reactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    targetType: text('target_type', {
      enum: COMMENT_REACTION_TARGET_TYPES,
    }).notNull(),
    targetId: text('target_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: COMMENT_REACTION_KINDS }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('comment_reactions_user_target_uidx').on(
      t.userId,
      t.targetType,
      t.targetId,
    ),
    index('comment_reactions_target_kind_idx').on(
      t.targetType,
      t.targetId,
      t.kind,
    ),
    index('comment_reactions_target_created_idx').on(
      t.targetType,
      t.targetId,
      t.createdAt,
      t.id,
    ),
  ],
);
