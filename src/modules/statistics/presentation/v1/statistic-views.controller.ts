import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import { viewerKey } from '@/shared/http/viewer-key';
import type {
  GetStatisticViewReportUseCase,
  RecordStatisticViewBySlugUseCase,
} from '../../application/use-cases/statistic-views.use-cases';

export class StatisticViewsController {
  constructor(
    private readonly recordBySlug: RecordStatisticViewBySlugUseCase,
    private readonly viewReport: GetStatisticViewReportUseCase,
  ) {}

  recordViewBySlug(c: Context<{ Variables: AppVariables }>, slug: string) {
    return this.recordBySlug
      .execute(slug, viewerKey(c))
      .then(() => c.json({ success: true as const, data: null }));
  }

  listDaily(c: Context<{ Variables: AppVariables }>, days: number) {
    return this.viewReport.execute(days).then((report) =>
      c.json({
        success: true as const,
        data: {
          trend: report.trend,
          items: report.items.map((i) => ({
            statistic_id: i.statisticId,
            slug: i.slug,
            title: i.title,
            views: i.views,
            unique_viewers: i.uniqueViewers,
            last_viewed: i.lastViewed,
          })),
        },
      }),
    );
  }
}
