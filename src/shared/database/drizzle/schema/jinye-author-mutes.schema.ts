import { primaryKey, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.schema';

/**
 * Mute author Jinye satu arah.
 * muter tidak melihat jejak Jinye muted; muted tidak diberi tahu.
 * Tidak memutus chat / profil non-Jinye.
 */
export const jinyeAuthorMutes = sqliteTable(
  'jinye_author_mutes',
  {
    muterId: text('muter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mutedId: text('muted_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.muterId, t.mutedId] })],
);
