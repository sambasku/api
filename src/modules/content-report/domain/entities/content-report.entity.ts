import type {
  ContentReportEvidenceRow,
  ContentReportReason,
  ContentReportResolution,
  ContentReportSnapshot,
  ContentReportStatus,
  ContentReportTarget,
} from '@/shared/database/drizzle/schema/content-reports.schema';

export interface ContentReport {
  id: string;
  targetType: ContentReportTarget;
  targetId: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  reasonCode: ContentReportReason;
  note: string | null;
  targetSnapshot: ContentReportSnapshot | null;
  reporterEvidence: ContentReportEvidenceRow[];
  status: ContentReportStatus;
  resolution: ContentReportResolution | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export type ContentReportWithReporter = ContentReport;
