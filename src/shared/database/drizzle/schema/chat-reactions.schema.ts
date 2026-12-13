import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/** Same kinds as jinye / pantun / comment reactions. */
export const CHAT_REACTION_KINDS = [
  'love',
  'haha',
  'wow',
  'sad',
  'support',
] as const;

export type ChatReactionKind = (typeof CHAT_REACTION_KINDS)[number];

/**
 * Reaksi multi-jenis pada pesan chat publik (#456).
 * SoT Turso; ringkasan di-mirror ke Supabase `chat_messages.reaction_summary`.
 */
export const chatReactions = sqliteTable(
  'chat_reactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    messageId: text('message_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: CHAT_REACTION_KINDS }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('chat_reactions_user_message_uidx').on(t.userId, t.messageId),
    index('chat_reactions_message_kind_idx').on(t.messageId, t.kind),
    index('chat_reactions_message_created_idx').on(
      t.messageId,
      t.createdAt,
      t.id,
    ),
  ],
);
