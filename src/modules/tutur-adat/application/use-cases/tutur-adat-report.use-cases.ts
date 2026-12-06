import { ConflictError, NotFoundError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import {
  notifyReportToGroup,
  reportGroupDedupeKey,
  type ReportGroupCooldown,
} from '@/modules/wa/application/notify-report-to-group';
import type { ExplorationGroupNotifier } from '@/modules/wa/application/ports/exploration-group-notifier.port';
import {
  tuturAdatReports,
  type TuturAdatReportReason,
  type TuturAdatReportTarget,
} from '@/shared/database/drizzle/schema/tutur-adat.schema';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import type { TuturAdatRepository } from '../../domain/repositories/tutur-adat.repository';

export interface TuturAdatReport {
  id: string;
  targetType: TuturAdatReportTarget;
  targetId: string;
  userId: string;
  username: string | null;
  reasonCode: TuturAdatReportReason;
  note: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  resolution: 'dismissed' | 'taken_down' | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface SubmitReportInput {
  userId: string;
  targetType: TuturAdatReportTarget;
  targetId: string;
  reasonCode: TuturAdatReportReason;
  note: string | null;
  requestId?: string | null;
}

/** Laporan artikel/komentar. Pola pantun-report: admin memutuskan. */
export class TuturAdatReportUseCases {
  constructor(
    private readonly db: AppDatabase,
    private readonly tuturAdatRepo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly groupNotifier?: ExplorationGroupNotifier,
    private readonly reportCooldown?: ReportGroupCooldown,
  ) {}

  async submit(input: SubmitReportInput): Promise<TuturAdatReport> {
    const exists =
      input.targetType === 'entry'
        ? await this.tuturAdatRepo.findById(input.targetId)
        : await this.tuturAdatRepo.findCommentById(input.targetId);
    if (!exists) {
      throw new NotFoundError(
        input.targetType === 'entry'
          ? 'TUTUR_ADAT_NOT_FOUND'
          : 'COMMENT_NOT_FOUND',
        'Konten yang dilaporkan tidak ditemukan',
      );
    }
    const [row] = await this.db
      .insert(tuturAdatReports)
      .values({
        targetType: input.targetType,
        targetId: input.targetId,
        userId: input.userId,
        reasonCode: input.reasonCode,
        note: input.note,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();
    // Konflik = laporan open yang sama sudah ada dari user ini.
    if (!row) {
      throw new ConflictError(
        'REPORT_DUPLICATE',
        'Kamu sudah melaporkan konten ini. Tim kami sedang meninjaunya.',
      );
    }
    await this.auditRepo.record({
      userId: input.userId,
      action: 'report',
      entityType: input.targetType === 'entry' ? 'tutur_adat_entry' : 'tutur_adat_comment',
      entityId: input.targetId,
      newData: { reason_code: input.reasonCode },
      requestId: input.requestId ?? null,
    });
    await notifyReportToGroup(
      this.groupNotifier,
      {
        subtitle: input.targetType === 'entry' ? 'Tutur Adat' : 'Komentar Tutur Adat',
        userId: input.userId,
        dedupeKey: reportGroupDedupeKey(
          `tutur_adat:${input.targetType}`,
          input.targetId,
        ),
      },
      this.reportCooldown,
    );
    return this.toReport(row);
  }

  async list(
    status: 'open' | 'resolved' | 'dismissed' | undefined,
    cursor: string | undefined,
    limit: number,
  ): Promise<{ items: TuturAdatReport[]; nextCursor: string | null; hasMore: boolean }> {
    const conditions = [sql`${tuturAdatReports.userId} is not null`];
    if (status) conditions.push(eq(tuturAdatReports.status, status));
    if (cursor) conditions.push(lt(tuturAdatReports.id, cursor));
    const rows = await this.db
      .select()
      .from(tuturAdatReports)
      .where(and(...conditions))
      .orderBy(desc(tuturAdatReports.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((row) => this.toReport(row)),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
      hasMore,
    };
  }

  async resolve(input: {
    reportId: string;
    actorId: string;
    resolution: 'dismissed' | 'taken_down';
    resolutionNote: string | null;
  }): Promise<TuturAdatReport> {
    const [existing] = await this.db
      .select()
      .from(tuturAdatReports)
      .where(eq(tuturAdatReports.id, input.reportId))
      .limit(1);
    if (!existing) {
      throw new NotFoundError('REPORT_NOT_FOUND', 'Laporan tidak ditemukan');
    }
    if (existing.status !== 'open') {
      throw new ConflictError('REPORT_ALREADY_RESOLVED', 'Laporan ini sudah diproses');
    }
    if (input.resolution === 'taken_down') {
      if (existing.targetType === 'entry') {
        await this.tuturAdatRepo.markDeleted(existing.targetId, input.actorId);
      } else {
        const ok = await this.tuturAdatRepo.takedownComment(
          existing.targetId,
          input.actorId,
        );
        void ok; // komentar mungkin sudah ditakedown - laporan tetap ditutup
      }
    }
    const [row] = await this.db
      .update(tuturAdatReports)
      .set({
        status: 'resolved',
        resolution: input.resolution,
        resolutionNote: input.resolutionNote,
        resolvedBy: input.actorId,
        resolvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tuturAdatReports.id, input.reportId))
      .returning();
    await this.auditRepo.record({
      userId: input.actorId,
      action: `report:${input.resolution}`,
      entityType: 'tutur_adat_report',
      entityId: input.reportId,
      newData: { resolution: input.resolution },
    });
    if (!row) {
      throw new NotFoundError('REPORT_NOT_FOUND', 'Laporan tidak ditemukan');
    }
    return this.toReport(row);
  }

  private toReport(row: typeof tuturAdatReports.$inferSelect): TuturAdatReport {
    return {
      id: row.id,
      targetType: row.targetType as TuturAdatReportTarget,
      targetId: row.targetId,
      userId: row.userId,
      username: null,
      reasonCode: row.reasonCode as TuturAdatReportReason,
      note: row.note,
      status: row.status as TuturAdatReport['status'],
      resolution: row.resolution as TuturAdatReport['resolution'],
      resolutionNote: row.resolutionNote,
      resolvedBy: row.resolvedBy,
      resolvedAt: row.resolvedAt,
      createdAt: row.createdAt,
    };
  }
}
