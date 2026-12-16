import type {
  StatisticViewReport,
  StatisticViewsRepository,
} from '../../domain/repositories/statistic-views.repository';

export class RecordStatisticViewBySlugUseCase {
  constructor(private readonly repo: StatisticViewsRepository) {}

  execute(slug: string, viewerKey: string): Promise<void> {
    return this.repo.recordViewBySlug(slug, viewerKey);
  }
}

export class GetStatisticViewReportUseCase {
  constructor(private readonly repo: StatisticViewsRepository) {}

  execute(days: number): Promise<StatisticViewReport> {
    return this.repo.viewReport(days);
  }
}
