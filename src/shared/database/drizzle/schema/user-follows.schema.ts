import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.schema';

/**
 * Ikuti user-ke-user.
 * follower mengikuti followee. notify_bekesah hanya milik pengikut.
 */
export const userFollows = sqliteTable(
  'user_follows',
  {
    followerId: text('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followeeId: text('followee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    notifyBekesah: integer('notify_bekesah', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    index('user_follows_follower_created_idx').on(t.followerId, t.createdAt, t.followeeId),
    index('user_follows_followee_created_idx').on(t.followeeId, t.createdAt, t.followerId),
  ],
);
