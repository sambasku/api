import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ContentReport } from '../../domain/entities/content-report.entity';
import type {
  ContentReportListFilter,
  ContentReportRepository,
} from '../../domain/repositories/content-report.repository';

export class ListContentReportsUseCase {
  constructor(private readonly reports: ContentReportRepository) {}

  execute(filter: ContentReportListFilter): Promise<CursorPage<ContentReport>> {
    return this.reports.list(filter);
  }
}
