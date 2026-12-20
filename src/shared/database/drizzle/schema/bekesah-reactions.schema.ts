import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/** Permukaan reaksi. Bukan emoji. */
export const BEKESAH_REACTION_TARGETS = ['bekesah', 'bekesah_comment'] as const;
export type BekesahReactionTarget = (typeof BEKESAH_REACTION_TARGETS)[number];

/** Emoji, sama dengan jinye_reactions / comment_reactions. */
export const BEKESAH_REACTION_KINDS = ['love', 'haha', 'wow', 'sad', 'support'] as const;
export type BekesahReactionKind = (typeof BEKESAH_REACTION_KINDS)[number];

/**
 * Reaksi emoji pada Bekesah atau komentarnya.
 * target_id polymorphic (tanpa FK), pola comment_reactions.
 */
export const bekesahReactions = sqliteTable(
  'bekesah_reactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    targetType: text('target_type', { enum: BEKESAH_REACTION_TARGETS }).notNull(),
    targetId: text('target_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: BEKESAH_REACTION_KINDS }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('bekesah_reactions_user_target_uidx').on(t.userId, t.targetType, t.targetId),
    index('bekesah_reactions_target_kind_idx').on(t.targetType, t.targetId, t.kind),
  ],
);
