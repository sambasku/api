import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SubmitContentReportUseCase } from '../../application/use-cases/submit-content-report.use-case';
import type { ContentReportRepository } from '../../domain/repositories/content-report.repository';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/app-error';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';

const REPORTER = '01JDREPORTER00000000000001';
const AUTHOR = '01JDAUTHOR0000000000000001';
const TARGET_ID = '01JDCOMMENT000000000000001';

function makeDeps(overrides: {
  target?: Awaited<ReturnType<ContentReportRepository['findTarget']>>;
  open?: Awaited<ReturnType<ContentReportRepository['findOpenByUser']>>;
} = {}) {
  const reports = {
    findTarget: vi.fn().mockResolvedValue(
      'target' in overrides
        ? overrides.target
        : {
            ownerId: AUTHOR,
            body: 'halo dunia',
            imageUrls: null,
            status: 'published',
            username: 'budi',
            displayName: 'Budi',
          },
    ),
    findOpenByUser: vi.fn().mockResolvedValue(
      'open' in overrides ? overrides.open : null,
    ),
    create: vi.fn().mockResolvedValue({
      id: '01JDCREATED000000000000001',
      targetType: 'comment',
      targetId: TARGET_ID,
      userId: REPORTER,
      reasonCode: 'spam',
      note: null,
      targetSnapshot: {
        owner_id: AUTHOR,
        body: 'halo dunia',
        image_urls: null,
        status: 'published',
        username: 'budi',
        display_name: 'Budi',
      },
      status: 'open',
      createdAt: new Date('2026-10-25T00:00:00Z'),
    }),
  } as unknown as ContentReportRepository;

  const audit = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogRepository;

  return { reports, audit };
}

const baseCmd = {
  targetType: 'comment' as const,
  targetId: TARGET_ID,
  userId: REPORTER,
  reasonCode: 'spam',
};

describe('SubmitContentReportUseCase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('alasan di luar daftar → ValidationError', async () => {
    const { reports, audit } = makeDeps();
    await expect(
      new SubmitContentReportUseCase(reports, audit).execute({
        ...baseCmd,
        reasonCode: 'ngawur',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('alasan other tanpa catatan → ValidationError field note', async () => {
    const { reports, audit } = makeDeps();
    const err = await new SubmitContentReportUseCase(reports, audit)
      .execute({ ...baseCmd, reasonCode: 'other', note: '   ' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).details?.[0]?.field).toBe('note');
  });

  it('tamu (anonim) → ForbiddenError LOGIN_REQUIRED', async () => {
    const { reports, audit } = makeDeps();
    await expect(
      new SubmitContentReportUseCase(reports, audit).execute({
        ...baseCmd,
        userId: ANONIM_USER_ID,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('target tidak ada → NotFoundError', async () => {
    const { reports, audit } = makeDeps({ target: null });
    await expect(
      new SubmitContentReportUseCase(reports, audit).execute(baseCmd),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('melaporkan konten sendiri → BadRequest CANNOT_REPORT_OWN', async () => {
    const { reports, audit } = makeDeps({
      target: {
        ownerId: REPORTER,
        body: 'milik sendiri',
        imageUrls: null,
        status: 'published',
        username: 'aku',
        displayName: 'Aku',
      },
    });
    const err = await new SubmitContentReportUseCase(reports, audit)
      .execute(baseCmd)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestError);
    expect((err as BadRequestError).errorCode).toBe('CANNOT_REPORT_OWN');
  });

  it('duplikat open → created false, tidak create lagi', async () => {
    const existing = {
      id: '01JDEXISTING00000000000001',
      targetType: 'comment' as const,
      targetId: TARGET_ID,
      userId: REPORTER,
      reasonCode: 'spam' as const,
      note: null,
      targetSnapshot: null,
      status: 'open' as const,
      createdAt: new Date('2026-10-20T00:00:00Z'),
    };
    const { reports, audit } = makeDeps({ open: existing as never });
    const result = await new SubmitContentReportUseCase(reports, audit).execute(
      baseCmd,
    );
    expect(result.created).toBe(false);
    expect(result.report.id).toBe(existing.id);
    expect(reports.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('sukses → create + snapshot terisi + audit', async () => {
    const { reports, audit } = makeDeps();
    const result = await new SubmitContentReportUseCase(reports, audit).execute(
      baseCmd,
    );
    expect(result.created).toBe(true);
    expect(reports.create).toHaveBeenCalledWith(
      expect.objectContaining({
        targetType: 'comment',
        targetId: TARGET_ID,
        userId: REPORTER,
        reasonCode: 'spam',
        targetSnapshot: expect.objectContaining({
          owner_id: AUTHOR,
          body: 'halo dunia',
          username: 'budi',
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it('insert baru → kabar WA singkat; dup silent tidak kirim', async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    const { reports, audit } = makeDeps();
    await new SubmitContentReportUseCase(reports, audit, { notify }).execute(
      baseCmd,
    );
    expect(notify).toHaveBeenCalledWith({
      jenis: 'Komentar',
      name: '-',
      userId: REPORTER,
      heading: 'Ada laporan baru.',
      jenisLabel: 'Kategori',
      eventKey: 'ugc_report_submitted',
    });

    notify.mockClear();
    const existing = {
      id: '01JDEXISTING00000000000001',
      targetType: 'comment' as const,
      targetId: TARGET_ID,
      userId: REPORTER,
      reasonCode: 'spam' as const,
      note: null,
      targetSnapshot: null,
      status: 'open' as const,
      createdAt: new Date('2026-10-20T00:00:00Z'),
    };
    const dup = makeDeps({ open: existing as never });
    await new SubmitContentReportUseCase(dup.reports, dup.audit, {
      notify,
    }).execute(baseCmd);
    expect(notify).not.toHaveBeenCalled();
  });

  it('evidence pada target non-user → BadRequest EVIDENCE_NOT_ALLOWED', async () => {
    const { reports, audit } = makeDeps();
    const err = await new SubmitContentReportUseCase(reports, audit)
      .execute({
        ...baseCmd,
        evidenceImages: [
          { url: 'https://cdn.example/a.webp', provider_file_id: 'f1' },
        ],
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestError);
    expect((err as BadRequestError).errorCode).toBe('EVIDENCE_NOT_ALLOWED');
  });

  it('laporan user dengan evidence → reporterEvidence tersimpan', async () => {
    const { reports, audit } = makeDeps({
      target: {
        ownerId: AUTHOR,
        body: null,
        imageUrls: null,
        status: 'active',
        username: 'budi',
        displayName: 'Budi',
      },
    });
    const evidence = [{ url: 'https://cdn.example/a.webp', provider_file_id: 'f1' }];
    await new SubmitContentReportUseCase(reports, audit).execute({
      ...baseCmd,
      targetType: 'user',
      targetId: AUTHOR,
      evidenceImages: evidence,
    });
    expect(reports.create).toHaveBeenCalledWith(
      expect.objectContaining({ reporterEvidence: evidence }),
    );
  });

  it('voice_participant diterima sebagai target type', async () => {
    const { reports, audit } = makeDeps({
      target: {
        ownerId: AUTHOR,
        body: null,
        imageUrls: null,
        status: 'active',
        username: 'budi',
        displayName: 'Budi',
      },
    });
    const result = await new SubmitContentReportUseCase(reports, audit).execute({
      ...baseCmd,
      targetType: 'voice_participant',
      targetId: AUTHOR,
    });
    expect(result.created).toBe(true);
    expect(reports.create).toHaveBeenCalledWith(
      expect.objectContaining({ targetType: 'voice_participant' }),
    );
  });
});
