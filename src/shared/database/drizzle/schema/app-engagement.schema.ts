import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.schema';

/** Satu sesi foreground app (login atau guest via device_id). */
export const appSessions = sqliteTable(
  'app_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id),
    deviceId: text('device_id').notNull(),
    startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp' }).notNull(),
    durationSec: integer('duration_sec').notNull(),
    platform: text('platform').notNull(), // android | ios
    appVersion: text('app_version'),
    appFlavor: text('app_flavor'),
    dateWib: text('date_wib').notNull(), // YYYY-MM-DD awal sesi (WIB)
  },
  (t) => [
    index('app_sessions_started_at_idx').on(t.startedAt),
    index('app_sessions_user_started_idx').on(t.userId, t.startedAt),
    index('app_sessions_date_wib_idx').on(t.dateWib),
    index('app_sessions_device_started_idx').on(t.deviceId, t.startedAt),
  ],
);

/** Agregat harian WIB (diisi cron atau backfill dari app_sessions). */
export const appEngagementDaily = sqliteTable('app_engagement_daily', {
  dateWib: text('date_wib').primaryKey(),
  dau: integer('dau').notNull().default(0),
  sessions: integer('sessions').notNull().default(0),
  totalDurationSec: integer('total_duration_sec').notNull().default(0),
  loginSessions: integer('login_sessions').notNull().default(0),
  anonymousSessions: integer('anonymous_sessions').notNull().default(0),
});