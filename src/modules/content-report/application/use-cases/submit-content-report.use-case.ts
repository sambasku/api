import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import {
  contentReportSubtitle,
  notifyReportToGroup,
  reportGroupDedupeKey,
  type ReportGroupCooldown,
} from '@/modules/wa/application/notify-report-to-group';
import type { ExplorationGroupNotifier } from '@/modules/wa/application/ports/exploration-group-notifier.port';
import {
  CONTENT_REPORT_REASONS,
  type ContentReportEvidenceRow,
  type ContentReportSnapshot,
  type ContentReportTarget,
} from '@/shared/database/drizzle/schema/content-reports.schema';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/app-error';
import type { ContentReport } from '../../domain/entities/content-report.entity';
import type { ContentReportRepository } from '../../domain/repositories/content-report.repository';

export interface SubmitContentReportCommand {
  targetType: ContentReportTarget;
  targetId: string;
  userId: string;
  reasonCode: string;
  note?: string | null;
  evidenceImages?: ContentReportEvidenceRow[];
  requestId?: string | null;
}

export interface SubmitContentReportResult {
  report: ContentReport;
  /** true = laporan baru; false = open yang sudah ada (duplikat diam). */
  created: boolean;
}

export class SubmitContentReportUseCase {
  constructor(
    private readonly reports: ContentReportRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly groupNotifier?: ExplorationGroupNotifier,
    private readonly reportCooldown?: ReportGroupCooldown,
  ) {}

  async execute(cmd: SubmitContentReportCommand): Promise<SubmitContentReportResult> {
    if (!cmd.userId || cmd.userId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk melaporkan konten',
      );
    }

    if (!(CONTENT_REPORT_REASONS as readonly string[]).includes(cmd.reasonCode)) {
      throw new ValidationError([
        { field: 'reason_code', message: 'Pilih alasan dari daftar' },
      ]);
    }

    const note = cmd.note?.trim() || null;
    if (cmd.reasonCode === 'other' && !note) {
      throw new ValidationError([
        { field: 'note', message: 'Catatan wajib diisi untuk alasan ini' },
      ]);
    }

    const evidence = cmd.evidenceImages ?? [];
    if (evidence.length > 0 && cmd.targetType !== 'user') {
      throw new BadRequestError(
        'EVIDENCE_NOT_ALLOWED',
        'Lampiran bukti hanya untuk laporan profil',
      );
    }

    const target = await this.reports.findTarget(cmd.targetType, cmd.targetId);
    if (!target) {
      throw new NotFoundError(
        'CONTENT_REPORT_TARGET_NOT_FOUND',
        'Konten tidak ditemukan',
      );
    }

    if (target.ownerId === cmd.userId) {
      throw new BadRequestError(
        'CANNOT_REPORT_OWN',
        'Kamu tidak bisa melaporkan kontenmu sendiri',
      );
    }

    const open = await this.reports.findOpenByUser(
      cmd.targetType,
      cmd.targetId,
      cmd.userId,
    );
    if (open) {
      return { report: open, created: false };
    }

    const targetSnapshot: ContentReportSnapshot = {
      owner_id: target.ownerId,
      body: target.body,
      image_urls: target.imageUrls,
      status: target.status,
      username: target.username,
      display_name: target.displayName,
    };

    const row = await this.reports.create({
      targetType: cmd.targetType,
      targetId: cmd.targetId,
      userId: cmd.userId,
      reasonCode: cmd.reasonCode,
      note,
      targetSnapshot,
      reporterEvidence: evidence,
    });

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'content_report',
      entityId: row.id,
      newData: {
        target_type: cmd.targetType,
        target_id: cmd.targetId,
        reason_code: cmd.reasonCode,
        status: 'open',
      },
      requestId: cmd.requestId ?? null,
    });

    await notifyReportToGroup(
      this.groupNotifier,
      {
        subtitle: contentReportSubtitle(cmd.targetType),
        userId: cmd.userId,
        dedupeKey: reportGroupDedupeKey(
          `content:${cmd.targetType}`,
          cmd.targetId,
        ),
      },
      this.reportCooldown,
    );

    return { report: row, created: true };
  }
}
