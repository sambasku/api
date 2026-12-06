import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.schema';

/**
 * Deny remint voice setelah kick (TTL ~15 menit).
 * Satu baris per user; kick ulang menimpa denied_until.
 */
export const voiceKickDenials = sqliteTable('voice_kick_denials', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  deniedUntil: integer('denied_until', { mode: 'timestamp' }).notNull(),
  kickedBy: text('kicked_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});
