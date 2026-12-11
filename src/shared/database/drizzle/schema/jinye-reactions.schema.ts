import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { jinye } from './jinye.schema';
import { users } from './users.schema';

export const JINYE_REACTION_KINDS = [
  'love',
  'haha',
  'wow',
  'sad',
  'support',
] as const;

export type JinyeReactionKind = (typeof JINYE_REACTION_KINDS)[number];

export const jinyeReactions = sqliteTable(
  'jinye_reactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    jinyeId: text('jinye_id')
      .notNull()
      .references(() => jinye.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: JINYE_REACTION_KINDS }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('jinye_reactions_user_jinye_uidx').on(t.userId, t.jinyeId),
    index('jinye_reactions_jinye_kind_idx').on(t.jinyeId, t.kind),
    index('jinye_reactions_jinye_created_idx').on(t.jinyeId, t.createdAt, t.id),
  ],
);