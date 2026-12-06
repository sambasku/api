import { ConflictError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import {
  notifyReportToGroup,
  reportGroupDedupeKey,
  type ReportGroupCooldown,
} from '@/modules/wa/application/notify-report-to-group';
import type { ExplorationGroupNotifier } from '@/modules/wa/application/ports/exploration-group-notifier.port';
import type { WordReportReasonCode } from '@/modules/word/domain/entities/word.entity';
import { normalizeTakedownNote } from '@/modules/word/domain/takedown-reason';
import type { WordRepository } from '@/modules/word/domain/repositories/word.repository';
import type { WordReport } from '../../domain/entities/word-report.entity';
import type { WordReportRepository } from '../../domain/repositories/word-report.repository';
import { hasConflictingUsageLabels } from '@/shared/constants/usage-labels';

export interface CreateWordReportCommand {
  wordId: string;
  imageId?: string | null;
  meaningId?: string | null;
  userId: string;
  reasonCode: WordReportReasonCode;
  note?: string | null;
  requestId?: string | null;
}

export class CreateWordReportUseCase {
  constructor(
    private readonly reports: WordReportRepository,
    private readonly words: WordRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly groupNotifier?: ExplorationGroupNotifier,
    private readonly reportCooldown?: ReportGroupCooldown,
  ) {}

  async execute(cmd: CreateWordReportCommand): Promise<WordReport> {
    const imageId = cmd.imageId?.trim() || null;
    const meaningId = cmd.meaningId?.trim() || null;

    if (imageId && meaningId) {
      throw new ValidationError([
        { field: 'meaning_id', message: 'Laporan tidak bisa sekaligus foto dan makna' },
      ]);
    }
    if (cmd.reasonCode === 'violent_image' && !imageId) {
      throw new ValidationError([
        { field: 'image_id', message: 'ID foto wajib diisi untuk laporan kekerasan' },
      ]);
    }
    if (cmd.reasonCode !== 'violent_image' && imageId) {
      throw new ValidationError([
        { field: 'image_id', message: 'image_id hanya untuk alasan violent_image' },
      ]);
    }
    if (cmd.reasonCode === 'violent_image' && meaningId) {
      throw new ValidationError([
        { field: 'meaning_id', message: 'Laporan makna tidak memakai alasan violent_image' },
      ]);
    }

    const note = normalizeTakedownNote(cmd.reasonCode, cmd.note);
    const word = await this.words.findById(cmd.wordId);
    if (!word) {
      throw new NotFoundError('WORD_NOT_FOUND', 'Kata dengan id tersebut tidak ditemukan');
    }
    if (word.status !== 'published') {
      throw new ConflictError('WORD_NOT_REPORTABLE', 'Hanya entri yang tayang yang bisa dilaporkan');
    }

    if (imageId) {
      const image = await this.words.findWordImageById(imageId);
      if (!image || image.wordId !== cmd.wordId) {
        throw new NotFoundError('WORD_IMAGE_NOT_FOUND', 'Gambar kata tidak ditemukan');
      }
    }

    if (meaningId) {
      const meaning = await this.words.findMeaningById(meaningId);
      if (!meaning || meaning.wordId !== cmd.wordId) {
        throw new NotFoundError('MEANING_NOT_FOUND', 'Makna tidak ditemukan pada kata ini');
      }
    }

    const open = await this.reports.findOpenByUserAndWord(cmd.userId, cmd.wordId, {
      imageId,
      meaningId,
    });
    if (open) {
      throw new ConflictError(
        'WORD_REPORT_ALREADY_OPEN',
        meaningId
          ? 'Kamu sudah melaporkan makna ini dan laporannya masih terbuka'
          : imageId
            ? 'Kamu sudah melaporkan foto ini dan laporannya masih terbuka'
            : 'Kamu sudah melaporkan entri ini dan laporannya masih terbuka',
      );
    }

    // Auto-flag "kasar" for vulgar content (entri/makna; bukan foto)
    let updatedWord = word;
    const originalUsageLabels = [...(word.usageLabels ?? [])];
    if (
      cmd.reasonCode === 'vulgar' &&
      !imageId &&
      !hasConflictingUsageLabels(word.usageLabels ?? [])
    ) {
      const newLabels = new Set(word.usageLabels ?? []);
      if (!newLabels.has('kasar')) {
        newLabels.add('kasar');
        updatedWord = { ...word, usageLabels: Array.from(newLabels) };
        await this.words.updateUsageLabels(cmd.wordId, Array.from(newLabels));
      }
    }

    const row = await this.reports.create({
      wordId: cmd.wordId,
      imageId,
      meaningId,
      userId: cmd.userId,
      reasonCode: cmd.reasonCode,
      note,
    });

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'word_report',
      entityId: row.id,
      newData: {
        word_id: cmd.wordId,
        image_id: imageId,
        meaning_id: meaningId,
        reason_code: cmd.reasonCode,
        status: 'open',
      },
      requestId: cmd.requestId ?? null,
    });

    if (cmd.reasonCode === 'vulgar' && originalUsageLabels.length !== (updatedWord.usageLabels ?? []).length) {
      await this.auditRepo.record({
        userId: cmd.userId,
        action: 'auto_flag_usage_label',
        entityType: 'word',
        entityId: cmd.wordId,
        oldData: { usageLabels: originalUsageLabels },
        newData: { usageLabels: updatedWord.usageLabels },
        requestId: cmd.requestId ?? null,
      });
    }

    const wordScope = meaningId
      ? 'word:meaning'
      : imageId
        ? 'word:image'
        : 'word';
    const wordTarget = meaningId ?? imageId ?? cmd.wordId;
    await notifyReportToGroup(
      this.groupNotifier,
      {
        subtitle: 'Kata',
        userId: cmd.userId,
        dedupeKey: reportGroupDedupeKey(wordScope, wordTarget),
      },
      this.reportCooldown,
    );

    return row;
  }
}
