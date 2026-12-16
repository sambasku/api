import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { dataStatistics } from './data-statistics.schema';

/**
 * Analitik internal statistik wilayah (docs/api/81-api-statistics.md,
 * mobile#498). Satu baris per (statistik, hari WIB, viewer):
 * - `count(*)` = view unik harian,
 * - `sum(count)` = total dilihat (naik tiap buka ulang di hari yang sama).
 */
export const statisticViews = sqliteTable(
  'statistic_views',
  {
    statisticId: text('statistic_id')
      .notNull()
      .references(() => dataStatistics.id),
    day: text('day').notNull(),
    viewerKey: text('viewer_key').notNull(),
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.statisticId, t.day, t.viewerKey] }),
    index('statistic_views_day_idx').on(t.day),
  ],
);
