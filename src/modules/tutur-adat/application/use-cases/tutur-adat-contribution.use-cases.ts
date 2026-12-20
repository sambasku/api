import { buildCommentEditHistoryWire, resolveCommentParentId } from '@/shared/comment/comment-threading';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import type { ExplorationGroupNotifier } from '@/modules/wa/application/ports/exploration-group-notifier.port';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { commentFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import {
  clearSocialHashtags,
  indexCommentHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';
import type {
  TuturAdatComment,
  TuturAdatContribution,
} from '../../domain/entities/tutur-adat.entity';
import type {
  TuturAdatRepository,
  NewTuturAdatContributionInput,
} from '../../domain/repositories/tutur-adat.repository';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import { validateTuturAdatPayload } from './entry.use-cases';

// ---------------------------------------------------------------- komentar

export interface CreateCommentInput {
  entryId: string;
  parentId?: string | null;
  userId: string;
  body: string;
  imageUrl?: string | null;
  requestId?: string | null;
}

export class ListTuturAdatCommentsUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(
    entryId: string,
    cursor: string | undefined,
    limit: number,
    viewerId?: string | null,
  ): Promise<CursorPage<TuturAdatComment>> {
    return this.repo.listComments(entryId, {
      status: 'published',
      cursor,
      limit,
      viewerId,
    });
  }

  async getEditHistory(commentId: string) {
    const comment = await this.repo.findCommentById(commentId);
    if (!comment) {
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    return buildCommentEditHistoryWire(comment, []);
  }
}


export class CreateTuturAdatCommentUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(input: CreateCommentInput): Promise<TuturAdatComment> {
    await assertCanContribute(input.userId);
    const entry = await this.repo.findById(input.entryId);
    if (!entry || entry.status !== 'published') {
      throw new NotFoundError(
        'TUTUR_ADAT_NOT_FOUND',
        'Entri tidak ditemukan atau sudah tidak tayang',
      );
    }

    const rawBody = input.body?.trim() ?? '';
    const imageUrl = input.imageUrl?.trim() || null;
    if (rawBody.length === 0 && !imageUrl) {
      throw new ValidationError([
        { field: 'body', message: 'Komentar atau foto wajib diisi' },
      ]);
    }
    if (rawBody.length > 1000) {
      throw new BadRequestError('VALIDATION_ERROR', 'Komentar 1-1000 karakter', [
        { field: 'body', message: 'Komentar maksimal 1000 karakter' },
      ]);
    }

    let filtered = '';
    let bodyOriginal: string | null = null;
    if (rawBody.length > 0) {
      const body = await assertUgcTextQualityWithStrike(rawBody, {
        userId: input.userId,
        abuse: this.abuse,
        entityType: 'tutur_adat_comment',
        requestId: input.requestId,
        minMeaningfulChars: 1,
      });
      const blocked = await this.blocklistRepo.listAllActiveWords();
      filtered = applyBlocklistFilter(body, blocked);
      bodyOriginal = filtered !== body ? body : null;
    }

    const parentId = await resolveCommentParentId({
      rawParentId: input.parentId,
      hostId: input.entryId,
      findParent: async (id) => {
        const parent = await this.repo.findCommentById(id);
        return parent
          ? {
              id: parent.id,
              hostId: parent.entryId,
              parentId: parent.parentId,
              status: parent.status,
            }
          : null;
      },
    });
    const created = await this.repo.createComment({
      entryId: input.entryId,
      parentId,
      userId: input.userId,
      body: filtered,
      bodyOriginal,
      imageUrl,
    });
    await this.auditRepo.record({
      userId: input.userId,
      action: 'create',
      entityType: 'tutur_adat_comment',
      entityId: created.id,
      newData: { entry_id: entry.id },
      requestId: input.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'tutur_adat_comment_created',
      actorId: input.userId,
      targetId: created.id,
      dedupeKey: `tutur_adat_comment:${created.id}`,
      payload: commentFeedPayload({
        body: created.body,
        hasImage: Boolean(imageUrl),
      }),
    });

    await indexCommentHashtags(this.hashtags, created, created.createdAt);
    return created;
  }
}


export class UpdateTuturAdatCommentUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(input: {
    commentId: string;
    userId: string;
    body: string;
    requestId?: string | null;
  }): Promise<TuturAdatComment> {
    await assertCanContribute(input.userId);
    const existing = await this.repo.findCommentById(input.commentId);
    if (!existing || existing.status !== 'published') {
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    if (existing.userId !== input.userId) {
      throw new ForbiddenError('COMMENT_NOT_OWNER', 'Kamu hanya bisa mengubah komentar sendiri');
    }
    const body = input.body.trim();
    if (body.length === 0 || body.length > 1000) {
      throw new BadRequestError('VALIDATION_ERROR', 'Komentar 1-1000 karakter', [
        { field: 'body', message: 'Komentar antara 1 sampai 1000 karakter' },
      ]);
    }
    await assertUgcTextQualityWithStrike(body, {
      userId: input.userId,
      abuse: this.abuse,
      entityType: 'comment',
      requestId: input.requestId,
    });
    const blocked = await this.blocklistRepo.listAllActiveWords();
    const filtered = applyBlocklistFilter(body, blocked);
    const updated = await this.repo.updateCommentWithRevision({
      commentId: input.commentId,
      editorId: input.userId,
      body: filtered,
    });
    if (!updated) {
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    await this.auditRepo.record({
      userId: input.userId,
      action: 'update',
      entityType: 'comment',
      entityId: input.commentId,
      requestId: input.requestId ?? null,
    });
    await indexCommentHashtags(
      this.hashtags,
      updated,
      updated.createdAt,
    );
    return updated;
  }
}

export class DeleteTuturAdatCommentUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}
  async execute(commentId: string, userId: string): Promise<void> {
    const existing = await this.repo.findCommentById(commentId);
    if (
      existing &&
      existing.userId === userId &&
      existing.status === 'deleted_by_author'
    ) {
      await clearSocialHashtags(this.hashtags, 'comment', commentId);
      return;
    }
    const ok = await this.repo.markCommentDeletedByAuthor(commentId, userId);
    if (!ok) {
      const current = await this.repo.findCommentById(commentId);
      if (
        current &&
        current.userId === userId &&
        current.status === 'deleted_by_author'
      ) {
        await clearSocialHashtags(this.hashtags, 'comment', commentId);
        return;
      }
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    await clearSocialHashtags(this.hashtags, 'comment', commentId);
  }
}

export class TakedownTuturAdatCommentUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}
  async execute(commentId: string, actorId: string): Promise<void> {
    const existing = await this.repo.findCommentById(commentId);
    if (existing?.status === 'taken_down') {
      await clearSocialHashtags(this.hashtags, 'comment', commentId);
      return;
    }
    const ok = await this.repo.takedownComment(commentId, actorId);
    if (!ok) {
      const current = await this.repo.findCommentById(commentId);
      if (current?.status === 'taken_down') {
        await clearSocialHashtags(this.hashtags, 'comment', commentId);
        return;
      }
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    await this.auditRepo.record({
      userId: actorId,
      action: 'takedown',
      entityType: 'comment',
      entityId: commentId,
    });
    await clearSocialHashtags(this.hashtags, 'comment', commentId);
  }
}


export interface SubmitContributionInput {
  userId: string;
  kind: 'new' | 'edit';
  entryId: string | null;
  payload: {
    title: string;
    body_md: string;
    category_id: string;
    tags: string[];
  };
  requestId?: string | null;
}

export class SubmitTuturAdatContributionUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    // blocklist tidak dipakai di submit (entri dimoderasi manual);
    // di-keep untuk simetri DI dengan use case komentar.
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly groupNotifier?: ExplorationGroupNotifier,
  ) {
    void this.blocklistRepo;
  }

  private async notifyGroup(
    userId: string,
    kind: 'new' | 'edit',
    title: string,
    resubmit = false,
  ): Promise<void> {
    try {
      await this.groupNotifier?.notify({
        jenis: kind === 'edit' ? 'Tutur Adat (perbaikan)' : 'Tutur Adat',
        name: title.trim() || 'tanpa nama',
        userId,
        resubmit,
      });
    } catch {
      // Gagal kirim grup tidak membatalkan usulan.
    }
  }

  async execute(input: SubmitContributionInput): Promise<TuturAdatContribution> {
    await assertCanContribute(input.userId);
    validateTuturAdatPayload(input.payload);

    // Quality gate isi (sama seperti komentar/pantun, tapi non-blocking
    // untuk entri panjang: strike dicatat, teks tetap dinilai admin).
    await assertUgcTextQualityWithStrike(
      input.payload.title,
      {
        userId: input.userId,
        abuse: this.abuse,
        entityType: 'tutur_adat_contribution',
        requestId: input.requestId,
        field: 'title',
      },
    );

    const categories = await this.repo.listCategories();
    if (
      !categories.some(
        (c) => c.id === input.payload.category_id && c.status === 'published',
      )
    ) {
      throw new BadRequestError(
        'CATEGORY_NOT_FOUND',
        'Kategori entri tidak ditemukan',
        [{ field: 'category_id', message: 'Pilih kategori yang valid' }],
      );
    }

    let article = null;
    let baseUpdatedAt: Date | null = null;
    let resolvedEntryId: string | null = null;
    if (input.kind === 'edit') {
      if (!input.entryId) {
        throw new BadRequestError(
          'VALIDATION_ERROR',
          'Usulan edit wajib menyebut entri',
          [{ field: 'entry_id', message: 'Entri wajib dipilih' }],
        );
      }
      // Klien sering kirim slug dari URL; normalisasi ke ULID sebelum simpan.
      article =
        (await this.repo.findById(input.entryId)) ??
        (await this.repo.findBySlug(input.entryId));
      if (!article || article.status !== 'published') {
        throw new NotFoundError(
          'TUTUR_ADAT_NOT_FOUND',
          'Entri tidak ditemukan atau sudah tidak tayang',
        );
      }
      resolvedEntryId = article.id;
      baseUpdatedAt = article.updatedAt ?? article.createdAt;
      if (await this.repo.hasActiveEditByOthers(resolvedEntryId, input.userId)) {
        throw new ConflictError(
          'CONTRIBUTION_CONFLICT',
          'Sudah ada usulan perubahan lain untuk entri ini. Tunggu sampai diproses ya.',
        );
      }
    }

    const created = await this.repo.createContribution({
      userId: input.userId,
      kind: input.kind,
      entryId: resolvedEntryId,
      payload: input.payload,
      baseUpdatedAt,
    });
    await this.auditRepo.record({
      userId: input.userId,
      action: 'submit',
      entityType: 'tutur_adat_contribution',
      entityId: created.id,
      newData: { kind: input.kind, entry_id: resolvedEntryId },
      requestId: input.requestId ?? null,
    });
    await this.notifyGroup(input.userId, input.kind, input.payload.title);
    return created;
  }
}

/**
 * Update usulan milik pengusul selama belum diverifikasi
 * (`pending` atau `needs_revision`) - payload diganti in-place.
 * Alias historis: ResubmitTuturAdatContributionUseCase (PATCH yang sama).
 */
export class UpdateTuturAdatContributionUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly groupNotifier?: ExplorationGroupNotifier,
  ) {
    void this.blocklistRepo;
    void this.abuse;
  }

  private async notifyGroup(
    userId: string,
    kind: 'new' | 'edit',
    title: string,
    resubmit = false,
  ): Promise<void> {
    try {
      await this.groupNotifier?.notify({
        jenis: kind === 'edit' ? 'Tutur Adat (perbaikan)' : 'Tutur Adat',
        name: title.trim() || 'tanpa nama',
        userId,
        resubmit,
      });
    } catch {
      // Gagal kirim grup tidak membatalkan usulan.
    }
  }

  async execute(input: {
    contributionId: string;
    userId: string;
    payload: SubmitContributionInput['payload'];
    requestId?: string | null;
  }): Promise<TuturAdatContribution> {
    await assertCanContribute(input.userId);
    const existing = await this.repo.findContributionById(input.contributionId);
    if (!existing || existing.userId !== input.userId) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    if (existing.status !== 'pending' && existing.status !== 'needs_revision') {
      throw new ConflictError(
        'CONTRIBUTION_NOT_EDITABLE',
        'Usulan yang sudah diverifikasi tidak bisa diubah',
      );
    }
    validateTuturAdatPayload(input.payload);

    const wasNeedsRevision = existing.status === 'needs_revision';
    const updated = await this.repo.updateContributionPayload({
      id: existing.id,
      payload: input.payload,
      resetToPending: wasNeedsRevision,
    });
    if (!updated) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }

    await this.auditRepo.record({
      userId: input.userId,
      action: 'update',
      entityType: 'tutur_adat_contribution',
      entityId: updated.id,
      oldData: { status: existing.status },
      newData: { status: updated.status },
      requestId: input.requestId ?? null,
    });
    // WA hanya saat kirim ulang dari revisi - edit pending biasa tidak spam grup.
    if (wasNeedsRevision) {
      await this.notifyGroup(
        input.userId,
        existing.kind,
        input.payload.title,
        true,
      );
    }
    return updated;
  }
}

/** @deprecated Pakai UpdateTuturAdatContributionUseCase - nama lama untuk DI. */
export const ResubmitTuturAdatContributionUseCase = UpdateTuturAdatContributionUseCase;

export class ListMyTuturAdatContributionsUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(
    userId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CursorPage<TuturAdatContribution>> {
    return this.repo.listContributions({ userId, cursor, limit });
  }
}

export class ReviewTuturAdatContributionUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    contributionId: string;
    decision: 'approve' | 'needs_revision' | 'reject';
    reviewerId: string;
    revisionNote?: string | null;
    rejectReasonCode?: string | null;
    rejectReasonText?: string | null;
    requestId?: string | null;
  }): Promise<TuturAdatContribution> {
    const contribution = await this.repo.findContributionById(input.contributionId);
    if (!contribution) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    if (contribution.status !== 'pending' && contribution.status !== 'needs_revision') {
      throw new ConflictError(
        'CONTRIBUTION_ALREADY_REVIEWED',
        'Usulan ini sudah diproses',
      );
    }

    if (input.decision === 'approve') {
      return this.approve(contribution, input);
    }

    const status =
      input.decision === 'needs_revision' ? 'needs_revision' : 'rejected';
    const reviewed = await this.repo.setContributionStatus({
      id: contribution.id,
      status,
      ...(input.decision === 'needs_revision'
        ? { revisionNote: input.revisionNote ?? null }
        : {
            rejectReasonCode: input.rejectReasonCode ?? 'other',
            rejectReasonText: input.rejectReasonText ?? null,
          }),
    });
    await this.auditRepo.record({
      userId: input.reviewerId,
      action: `review:${input.decision}`,
      entityType: 'tutur_adat_contribution',
      entityId: contribution.id,
      newData: { status },
      requestId: input.requestId ?? null,
    });
    if (!reviewed) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    return reviewed;
  }

  private async approve(
    contribution: TuturAdatContribution,
    input: NonNullable<Parameters<ReviewTuturAdatContributionUseCase['execute']>[0]>,
  ): Promise<TuturAdatContribution> {
    if (contribution.kind === 'edit') {
      return this.approveEdit(contribution, input);
    }
    // kind=new: buat entri published langsung.
    const { CreateEntryUseCase } = await import('./entry.use-cases');
    const creator = new CreateEntryUseCase(
      this.repo,
      this.auditRepo,
      this.activityEvents,
    );
    const article = await creator.execute({
      title: contribution.payload.title,
      bodyMd: contribution.payload.body_md,
      categoryId: contribution.payload.category_id,
      tags: contribution.payload.tags,
      createdBy: contribution.userId,
      status: 'published',
      requestId: input.requestId,
    });
    const reviewed = await this.repo.setContributionStatus({
      id: contribution.id,
      status: 'approved',
      resultEntryId: article.id,
    });
    await this.auditRepo.record({
      userId: input.reviewerId,
      action: 'review:approve',
      entityType: 'tutur_adat_contribution',
      entityId: contribution.id,
      newData: { status: 'approved', result_entry_id: article.id },
      requestId: input.requestId ?? null,
    });
    if (!reviewed) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    return reviewed;
  }

  private async approveEdit(
    contribution: TuturAdatContribution,
    input: {
      reviewerId: string;
      requestId?: string | null;
    },
  ): Promise<TuturAdatContribution> {
    if (!contribution.entryId) {
      throw new BadRequestError(
        'CONTRIBUTION_NO_TARGET',
        'Usulan edit tanpa entri target',
      );
    }
    const article = await this.repo.findById(contribution.entryId);
    if (!article) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    // Stale check: entri berubah sejak usulan dibuat.
    const baseMs = contribution.baseUpdatedAt?.getTime();
    const currentMs = (article.updatedAt ?? article.createdAt).getTime();
    if (baseMs !== null && baseMs !== undefined && baseMs !== currentMs) {
      throw new ConflictError(
        'CONTRIBUTION_STALE',
        'Entri sudah berubah sejak usulan dibuat. Tinjau ulang lalu setujui lagi.',
      );
    }
    const { UpdateEntryUseCase } = await import('./entry.use-cases');
    const updater = new UpdateEntryUseCase(this.repo, this.auditRepo);
    await updater.execute(article.id, {
      title: contribution.payload.title,
      bodyMd: contribution.payload.body_md,
      categoryId: contribution.payload.category_id,
      tags: contribution.payload.tags,
      editorId: input.reviewerId,
      contributionId: contribution.id,
      changeNote: 'Terima usulan perubahan',
      requestId: input.requestId,
    });
    const reviewed = await this.repo.setContributionStatus({
      id: contribution.id,
      status: 'approved',
      resultEntryId: article.id,
    });
    await this.auditRepo.record({
      userId: input.reviewerId,
      action: 'review:approve',
      entityType: 'tutur_adat_contribution',
      entityId: contribution.id,
      newData: { status: 'approved', result_entry_id: article.id },
      requestId: input.requestId ?? null,
    });
    if (!reviewed) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    return reviewed;
  }
}

export class ListTuturAdatContributionsUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(
    status: 'pending' | 'needs_revision' | 'approved' | 'rejected' | undefined,
    cursor: string | undefined,
    limit: number,
  ): Promise<CursorPage<TuturAdatContribution>> {
    return this.repo.listContributions({ status, cursor, limit });
  }
}

export type { NewTuturAdatContributionInput };
