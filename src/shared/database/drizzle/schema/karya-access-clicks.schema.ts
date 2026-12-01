import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { karyas } from './karyas.schema';

/**
 * Tap unik CTA akses karya per hari WIB (docs/api/63-api-karya-views.md).
 *
 * Satu baris per (karya, hari, viewer, access_kind). PK + ON CONFLICT DO NOTHING.
 */
export const karyaAccessClicks = sqliteTable(
  'karya_access_clicks',
  {
    karyaId: text('karya_id')
      .notNull()
      .references(() => karyas.id),
    day: text('day').notNull(),
    viewerKey: text('viewer_key').notNull(),
    accessKind: text('access_kind').notNull(),
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({
      columns: [t.karyaId, t.day, t.viewerKey, t.accessKind],
    }),
    index('karya_access_clicks_day_idx').on(t.day),
  ],
);