import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

/**
 * Dedupe kabar grup WA untuk laporan UGC per target.
 * Key contoh: `report:content:chat_message:01…` — bukan FK user.
 */
export const waGroupNotifyCooldowns = sqliteTable('wa_group_notify_cooldowns', {
  dedupeKey: text('dedupe_key').primaryKey().notNull(),
  lastSentAt: integer('last_sent_at', { mode: 'timestamp' }).notNull(),
});
