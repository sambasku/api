import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { VerifyMeaningUseCase } from '@/modules/word/application/use-cases/verify-meaning.use-case';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import { jinyeAskLemmaForAnswer } from '../utils/jinye-ask-lemma-guard';
import { normalizeAskText } from './answer-jinye-ask.use-case';

const MAX_BODY = 500;

function meaningfulChars(value: string): string {
  return value.replace(/[^\p{L}\p{N}]+/gu, '');
}

export interface PromoteJinyeAskAnswerCommand {
  jinyeId: string;
  commentId: string;
  actorId: string;
  roles: string[];
  body?: string | null;
  requestId?: string | null;
}

export interface PromoteJinyeAskAnswerResult {
  commentId: string;
  meaningId: string;
  wordId: string;
  body: string;
  isVerified: true;
}

/**
 * Verifikator promote jawaban jinye_ask pending jadi makna terverifikasi.
 * Boleh sunting teks dulu. Jawaban yang sudah verified tidak diubah.
 */
export class PromoteJinyeAskAnswerUseCase {
  constructor(
    private readonly repo: JinyeRepository,
    private readonly verifyMeaning: Pick<VerifyMeaningUseCase, 'execute'>,
    private readonly auditRepo: AuditLogRepository,
  ) {}

  async execute(
    cmd: PromoteJinyeAskAnswerCommand,
  ): Promise<PromoteJinyeAskAnswerResult> {
    if (!isVerifierRole(cmd.roles)) {
      throw new ForbiddenError(
        'FORBIDDEN',
        'Hanya verifikator yang bisa memverifikasi jawaban ini',
      );
    }

    const jinye = await this.repo.findById(cmd.jinyeId);
    if (!jinye || jinye.status !== 'published' || !jinye.askLemma) {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }

    const comment = await this.repo.findCommentById(cmd.commentId);
    if (
      !comment ||
      comment.jinyeId !== cmd.jinyeId ||
      comment.status !== 'published'
    ) {
      throw new NotFoundError(
        'JINYE_COMMENT_NOT_FOUND',
        'Komentar tidak ditemukan',
      );
    }

    const linked = await this.repo.findAskMeaningForComment?.(cmd.commentId);
    if (!linked || linked.jinyeId !== cmd.jinyeId) {
      throw new NotFoundError(
        'JINYE_ASK_ANSWER_NOT_FOUND',
        'Jawaban tidak ditemukan',
      );
    }
    if (linked.status === 'rejected') {
      throw new ValidationError([
        { field: 'body', message: 'Jawaban ini tidak bisa dipakai.' },
      ]);
    }
    if (linked.isVerified) {
      throw new ConflictError(
        'MEANING_ALREADY_VERIFIED',
        'Makna ini sudah terverifikasi',
      );
    }

    let body = comment.body;
    const incoming = cmd.body?.trim() ?? '';
    if (incoming.length > 0 && incoming !== comment.body) {
      body = await this.editAnswer({
        jinye,
        commentId: comment.id,
        currentBody: comment.body,
        actorId: cmd.actorId,
        incoming,
        wordId: linked.wordId,
        meaningId: linked.meaningId,
      });
    }

    await this.verifyMeaning.execute({
      meaningId: linked.meaningId,
      verified: true,
      actorId: cmd.actorId,
      requestId: cmd.requestId ?? null,
    });

    await this.auditRepo.record({
      userId: cmd.actorId,
      action: 'verify',
      entityType: 'jinye_ask_answer',
      entityId: cmd.commentId,
      oldData: {
        jinye_id: cmd.jinyeId,
        meaning_id: linked.meaningId,
        body: comment.body,
        is_verified: false,
      },
      newData: {
        body,
        is_verified: true,
        edited: body !== comment.body,
      },
      requestId: cmd.requestId ?? null,
    });

    return {
      commentId: cmd.commentId,
      meaningId: linked.meaningId,
      wordId: linked.wordId,
      body,
      isVerified: true,
    };
  }

  private async editAnswer(input: {
    jinye: { askLemma?: string | null; bodyOriginal?: string | null };
    commentId: string;
    currentBody: string;
    actorId: string;
    incoming: string;
    wordId: string;
    meaningId: string;
  }): Promise<string> {
    if (input.incoming.length > MAX_BODY) {
      throw new ValidationError([
        { field: 'body', message: `Teks maksimal ${MAX_BODY} karakter` },
      ]);
    }
    if (input.incoming === '-' || meaningfulChars(input.incoming).length < 3) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Artinya terlalu pendek. Tulis minimal 3 huruf.',
        },
      ]);
    }
    const lemma = jinyeAskLemmaForAnswer(input.jinye);
    if (normalizeAskText(input.incoming) === normalizeAskText(lemma)) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Jawaban tidak boleh sama dengan kata yang ditanya.',
        },
      ]);
    }
    const definitions =
      (await this.repo.listPublishedMeaningDefinitions?.(input.wordId)) ?? [];
    const wanted = normalizeAskText(input.incoming);
    const current = normalizeAskText(input.currentBody);
    if (
      definitions.some(
        (d) =>
          normalizeAskText(d) === wanted && normalizeAskText(d) !== current,
      )
    ) {
      throw new ValidationError([
        { field: 'body', message: 'Makna ini sudah ada.' },
      ]);
    }

    const updated = await this.repo.updateAskAnswerCommentText?.({
      commentId: input.commentId,
      editorId: input.actorId,
      body: input.incoming,
      bodyOriginal: null,
    });
    if (!updated) {
      throw new NotFoundError(
        'JINYE_COMMENT_NOT_FOUND',
        'Komentar tidak ditemukan',
      );
    }
    await this.repo.markCommentLemmaLinksStale(input.commentId);
    await this.repo.syncAskMeaningText?.(input.meaningId, input.incoming);
    return input.incoming;
  }
}
