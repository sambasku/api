import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.schema';

/**
 * Hari aktif streak per user (kalender WIB), diisi middleware
 * `createRecordActivityDayMiddleware` tiap aksi tulis yang sukses.
 * Privat: bukan feed, hanya dibaca untuk menghitung streak.
 */
export const userActivityDays = sqliteTable(
  'user_activity_days',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** `YYYY-MM-DD` WIB. */
    dayKey: text('day_key').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dayKey] })],
);
