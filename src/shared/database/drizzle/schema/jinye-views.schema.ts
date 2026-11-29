import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';
import { jinye } from './jinye.schema';

/** Seen receipt circle Jinye: 1 viewer hanya 1 row per jinye. */
export const jinyeViews = sqliteTable(
  'jinye_views',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    viewerId: text('viewer_id')
      .notNull()
      .references(() => users.id),
    jinyeId: text('jinye_id')
      .notNull()
      .references(() => jinye.id),
    seenAt: integer('seen_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('jinye_views_viewer_jinye_uidx').on(t.viewerId, t.jinyeId),
    index('jinye_views_jinye_seen_idx').on(t.jinyeId, t.seenAt),
    index('jinye_views_seen_at_idx').on(t.seenAt),
  ],
);
