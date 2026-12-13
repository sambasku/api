import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/** Same kinds as jinye_reactions (docs/api/56-api-jinye.md Phase 9). */
export const PANTUN_REACTION_KINDS = [
  'love',
  'haha',
  'wow',
  'sad',
  'support',
] as const;

export type PantunReactionKind = (typeof PANTUN_REACTION_KINDS)[number];

export const PANTUN_REACTION_TARGET_TYPES = ['pantun', 'pantun_reply'] as const;
export type PantunReactionTargetType =
  (typeof PANTUN_REACTION_TARGET_TYPES)[number];

/**
 * Reaksi multi-jenis pada pantun pembuka atau balasan.
 * Polymorphic target (preseden votes) - tanpa FK ke pantuns/pantun_replies.
 */
export const pantunReactions = sqliteTable(
  'pantun_reactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    targetType: text('target_type', {
      enum: PANTUN_REACTION_TARGET_TYPES,
    }).notNull(),
    targetId: text('target_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: PANTUN_REACTION_KINDS }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('pantun_reactions_user_target_uidx').on(
      t.userId,
      t.targetType,
      t.targetId,
    ),
    index('pantun_reactions_target_kind_idx').on(
      t.targetType,
      t.targetId,
      t.kind,
    ),
    index('pantun_reactions_target_created_idx').on(
      t.targetType,
      t.targetId,
      t.createdAt,
      t.id,
    ),
  ],
);
