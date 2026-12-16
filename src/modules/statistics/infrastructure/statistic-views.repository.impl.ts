import { and, eq, gte, sql } from 'drizzle-orm';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import { statisticViews } from '@/shared/database/drizzle/schema/statistic-views.schema';
import { dataStatistics } from '@/shared/database/drizzle/schema/data-statistics.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import type {
  StatisticViewReport,
  StatisticViewsRepository,
} from '../domain/repositories/statistic-views.repository';

function dayOffset(days: number): string {
  return searchDayWib(new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000));
}

export class StatisticViewsRepositoryImpl implements StatisticViewsRepository {
  constructor(private readonly db: AppDatabase) {}

  async recordViewBySlug(slug: string, viewerKey: string): Promise<void> {
    // Buka ulang di hari sama: baris tetap 1 (unik), count naik (total).
    await this.db.run(sql`
      INSERT INTO statistic_views (statistic_id, day, viewer_key, count)
      SELECT id, ${searchDayWib(new Date())}, ${viewerKey}, 1
      FROM data_statistics
      WHERE slug = ${slug}
        AND enabled = 1
      ON CONFLICT (statistic_id, day, viewer_key)
      DO UPDATE SET count = count + 1
    `);
  }

  async viewReport(days: number): Promise<StatisticViewReport> {
    const from = dayOffset(days);
    const itemRows = await this.db
      .select({
        statisticId: statisticViews.statisticId,
        slug: dataStatistics.slug,
        title: dataStatistics.metadataTitle,
        views: sql<number>`sum(${statisticViews.count})`.mapWith(Number),
        uniqueViewers: sql<number>`count(distinct ${statisticViews.viewerKey})`.mapWith(Number),
        lastViewed: sql<string>`max(${statisticViews.day})`,
      })
      .from(statisticViews)
      .innerJoin(dataStatistics, eq(dataStatistics.id, statisticViews.statisticId))
      .where(and(gte(statisticViews.day, from), eq(dataStatistics.enabled, 1)))
      .groupBy(statisticViews.statisticId)
      .orderBy(sql`sum(${statisticViews.count}) desc`);
    const trendRows = await this.db
      .select({
        day: statisticViews.day,
        views: sql<number>`sum(${statisticViews.count})`.mapWith(Number),
        unique: sql<number>`count(*)`.mapWith(Number),
      })
      .from(statisticViews)
      .where(gte(statisticViews.day, from))
      .groupBy(statisticViews.day)
      .orderBy(statisticViews.day);
    return {
      trend: trendRows,
      items: itemRows.map((r) => ({ ...r, lastViewed: r.lastViewed ?? null })),
    };
  }
}
