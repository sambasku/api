import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ContentReport } from '../../domain/entities/content-report.entity';
import type {
  ContentReportListFilter,
  ContentReportRepository,
} from '../../domain/repositories/content-report.repository';

export type ContentReportListItem = ContentReport & { targetMissing: boolean };

export class ListContentReportsUseCase {
  constructor(private readonly reports: ContentReportRepository) {}

  async execute(
    filter: ContentReportListFilter,
  ): Promise<CursorPage<ContentReportListItem>> {
    const page = await this.reports.list(filter);

    const byType = new Map<string, string[]>();
    for (const row of page.items) {
      const list = byType.get(row.targetType) ?? [];
      list.push(row.targetId);
      byType.set(row.targetType, list);
    }

    const existingByType = new Map<string, Set<string>>();
    await Promise.all(
      [...byType.entries()].map(async ([type, ids]) => {
        const set = await this.reports.listExistingTargetIds(
          type as ContentReport['targetType'],
          ids,
        );
        existingByType.set(type, set);
      }),
    );

    return {
      ...page,
      items: page.items.map((row) => ({
        ...row,
        targetMissing: !(existingByType.get(row.targetType)?.has(row.targetId) ?? false),
      })),
    };
  }
}
