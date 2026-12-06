import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { ConflictError, NotFoundError } from '@/shared/errors/app-error';
import type { ContentReport } from '../../domain/entities/content-report.entity';
import type { ContentReportRepository } from '../../domain/repositories/content-report.repository';

export interface ResolveContentReportCommand {
  id: string;
  resolution: 'dismissed' | 'taken_down';
  note?: string | null;
  actorId: string;
  requestId?: string | null;
}

/**
 * Tutup laporan. Hapus/tarik konten tetap lewat aksi admin yang sudah ada
 * (bukan auto-takedown di sini).
 */
export class ResolveContentReportUseCase {
  constructor(
    private readonly reports: ContentReportRepository,
    private readonly auditRepo: AuditLogRepository,
  ) {}

  async execute(cmd: ResolveContentReportCommand): Promise<ContentReport> {
    const row = await this.reports.findById(cmd.id);
    if (!row) {
      throw new NotFoundError(
        'CONTENT_REPORT_NOT_FOUND',
        'Laporan tidak ditemukan',
      );
    }
    if (row.status !== 'open') {
      throw new ConflictError(
        'REPORT_ALREADY_RESOLVED',
        'Laporan ini sudah ditindaklanjuti',
      );
    }

    const note = cmd.note?.trim() || null;

    if (cmd.resolution === 'taken_down') {
      await this.reports.resolveAllOpenForTarget({
        targetType: row.targetType,
        targetId: row.targetId,
        resolutionNote: note,
        resolvedBy: cmd.actorId,
      });
    } else {
      const ok = await this.reports.resolve({
        id: cmd.id,
        status: 'dismissed',
        resolution: 'dismissed',
        resolutionNote: note,
        resolvedBy: cmd.actorId,
      });
      if (!ok) {
        throw new ConflictError(
          'REPORT_ALREADY_RESOLVED',
          'Laporan ini sudah ditindaklanjuti',
        );
      }
    }

    await this.auditRepo.record({
      userId: cmd.actorId,
      action: 'content.report.resolve',
      entityType: row.targetType,
      entityId: row.targetId,
      newData: {
        report_id: cmd.id,
        resolution: cmd.resolution,
      },
      requestId: cmd.requestId ?? null,
    });

    const fresh = await this.reports.findById(cmd.id);
    if (!fresh) {
      throw new NotFoundError(
        'CONTENT_REPORT_NOT_FOUND',
        'Laporan tidak ditemukan',
      );
    }
    return fresh;
  }
}
