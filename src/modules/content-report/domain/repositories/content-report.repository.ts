import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  ContentReportEvidenceRow,
  ContentReportSnapshot,
  ContentReportStatus,
  ContentReportTarget,
} from '@/shared/database/drizzle/schema/content-reports.schema';
import type { ContentReport } from '../entities/content-report.entity';

export interface ContentReportListFilter {
  status?: ContentReportStatus;
  limit: number;
  cursor?: string;
}

export interface ContentTargetLookup {
  ownerId: string;
  body: string | null;
  imageUrls: string[] | null;
  status: string | null;
  username: string | null;
  displayName: string | null;
}

export interface ContentReportRepository {
  create(input: {
    targetType: ContentReportTarget;
    targetId: string;
    userId: string;
    reasonCode: string;
    note?: string | null;
    targetSnapshot: ContentReportSnapshot;
    reporterEvidence?: ContentReportEvidenceRow[];
  }): Promise<ContentReport>;
  findById(id: string): Promise<ContentReport | null>;
  findOpenByUser(
    targetType: ContentReportTarget,
    targetId: string,
    userId: string,
  ): Promise<ContentReport | null>;
  list(filter: ContentReportListFilter): Promise<CursorPage<ContentReport>>;
  resolve(input: {
    id: string;
    status: 'resolved' | 'dismissed';
    resolution: 'dismissed' | 'taken_down';
    resolutionNote?: string | null;
    resolvedBy: string;
  }): Promise<boolean>;
  resolveAllOpenForTarget(input: {
    targetType: ContentReportTarget;
    targetId: string;
    resolutionNote?: string | null;
    resolvedBy: string;
  }): Promise<void>;
  /** Lookup owner + bukti untuk snapshot. Null = target tidak ada / tidak layak dilapor. */
  findTarget(targetType: ContentReportTarget, targetId: string): Promise<ContentTargetLookup | null>;
  /**
   * Batch cek target masih ada (1 query per tipe). Dipakai list admin
   * untuk flag `target_missing` tanpa N+1.
   */
  listExistingTargetIds(
    targetType: ContentReportTarget,
    targetIds: string[],
  ): Promise<Set<string>>;
}
