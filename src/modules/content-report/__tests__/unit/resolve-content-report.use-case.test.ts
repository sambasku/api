import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ResolveContentReportUseCase } from '../../application/use-cases/resolve-content-report.use-case';
import type { ContentReportRepository } from '../../domain/repositories/content-report.repository';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { ConflictError, NotFoundError } from '@/shared/errors/app-error';

const REPORT_ID = '01JDREPORT0000000000000001';
const ACTOR = '01JDADMIN000000000000000001';
const TARGET_ID = '01JDCOMMENT000000000000001';

const openRow = {
  id: REPORT_ID,
  targetType: 'comment' as const,
  targetId: TARGET_ID,
  userId: '01JDREPORTER00000000000001',
  username: 'pelapor',
  displayName: 'Pelapor',
  reasonCode: 'spam' as const,
  note: null,
  targetSnapshot: {
    owner_id: '01JDAUTHOR0000000000000001',
    body: 'teks',
    image_urls: null,
    status: 'published',
    username: 'budi',
    display_name: 'Budi',
  },
  status: 'open' as 'open' | 'resolved' | 'dismissed',
  resolution: null as 'dismissed' | 'taken_down' | null,
  resolutionNote: null as string | null,
  resolvedBy: null as string | null,
  resolvedAt: null as Date | null,
  createdAt: new Date('2026-10-20T00:00:00Z'),
  updatedAt: null as Date | null,
};

function makeDeps(overrides: { row?: typeof openRow | null } = {}) {
  const reports = {
    findById: vi
      .fn()
      .mockResolvedValueOnce('row' in overrides ? overrides.row : openRow)
      .mockResolvedValue({
        ...openRow,
        status: 'dismissed',
        resolution: 'dismissed',
        resolvedBy: ACTOR,
        resolvedAt: new Date(),
      }),
    resolve: vi.fn().mockResolvedValue(true),
    resolveAllOpenForTarget: vi.fn().mockResolvedValue(undefined),
  } as unknown as ContentReportRepository;

  const audit = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogRepository;

  return { reports, audit };
}

describe('ResolveContentReportUseCase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('laporan tidak ada → NotFoundError', async () => {
    const { reports, audit } = makeDeps({ row: null });
    await expect(
      new ResolveContentReportUseCase(reports, audit).execute({
        id: REPORT_ID,
        resolution: 'dismissed',
        actorId: ACTOR,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sudah ditutup → ConflictError', async () => {
    const { reports, audit } = makeDeps({
      row: { ...openRow, status: 'dismissed' as const },
    });
    await expect(
      new ResolveContentReportUseCase(reports, audit).execute({
        id: REPORT_ID,
        resolution: 'dismissed',
        actorId: ACTOR,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('dismissed → resolve satu laporan', async () => {
    const { reports, audit } = makeDeps();
    await new ResolveContentReportUseCase(reports, audit).execute({
      id: REPORT_ID,
      resolution: 'dismissed',
      note: 'tidak melanggar',
      actorId: ACTOR,
    });
    expect(reports.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        id: REPORT_ID,
        status: 'dismissed',
        resolution: 'dismissed',
      }),
    );
    expect(reports.resolveAllOpenForTarget).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalled();
  });

  it('taken_down → tutup semua open pada target (tanpa auto-hapus konten)', async () => {
    const { reports, audit } = makeDeps();
    await new ResolveContentReportUseCase(reports, audit).execute({
      id: REPORT_ID,
      resolution: 'taken_down',
      note: 'langgar aturan',
      actorId: ACTOR,
    });
    expect(reports.resolveAllOpenForTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        targetType: 'comment',
        targetId: TARGET_ID,
        resolvedBy: ACTOR,
      }),
    );
    expect(reports.resolve).not.toHaveBeenCalled();
  });
});
