import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/**
 * Satu baris = satu post bertag yang lolos kuota jam.
 * Append-only: `clear` uses tidak menghapus baris ini, jadi hapus-lalu-post
 * ulang tetap terhitung.
 */
export const hashtagQuotaEvents = sqliteTable(
  'hashtag_quota_events',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [index('hashtag_quota_events_author_created_idx').on(t.authorId, t.createdAt)],
);
