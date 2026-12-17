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
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { commentFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import {
  clearSocialHashtags,
  indexCommentHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';
import type { StickerRepository } from '@/modules/sticker/domain/repositories/sticker.repository';
import type {
  ArticleComment,
  ArticleContribution,
} from '../../domain/entities/encyclopedia.entity';
import type {
  ArticleRepository,
  NewArticleContributionInput,
} from '../../domain/repositories/encyclopedia.repository';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ExplorationGroupNotifier } from '@/modules/wa/application/ports/exploration-group-notifier.port';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { WordVotePushCooldownGate } from '@/modules/notification/application/use-cases/word-vote-push-cooldown-gate';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import { applyRelatedFromContribution } from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import { validateArticlePayload } from './article.use-cases';

// ---------------------------------------------------------------- komentar

export interface CreateCommentInput {
  articleId: string;
  parentId?: string | null;
  userId: string;
  body: string;
  imageUrl?: string | null;
  stickerId?: string | null;
  requestId?: string | null;
}

export class ListArticleCommentsUseCase {
  constructor(private readonly repo: ArticleRepository) {}
  async execute(
    articleId: string,
    cursor: string | undefined,
    limit: number,
    viewerId?: string | null,
  ): Promise<CursorPage<ArticleComment>> {
    return this.repo.listComments(articleId, {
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
    const revisions =
      typeof this.repo.listCommentRevisions === 'function'
        ? await this.repo.listCommentRevisions(commentId)
        : [];
    return buildCommentEditHistoryWire(comment, revisions);
  }
}

export class CreateArticleCommentUseCase {
  constructor(
    private readonly repo: ArticleRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly stickerRepo?: StickerRepository,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(input: CreateCommentInput): Promise<ArticleComment> {
    await assertCanContribute(input.userId);
    const article = await this.repo.findById(input.articleId);
    if (!article || article.status !== 'published') {
      throw new NotFoundError(
        'ARTICLE_NOT_FOUND',
        'Artikel tidak ditemukan atau sudah tidak tayang',
      );
    }

    const rawBody = input.body?.trim() ?? '';
    const imageUrl = input.imageUrl?.trim() || null;
    const rawSticker = input.stickerId?.trim() ?? '';
    if (rawSticker && imageUrl) {
      throw new ValidationError([
        { field: 'sticker_id', message: 'Stiker tidak bisa digabung dengan foto' },
      ]);
    }
    let stickerId: string | null = null;
    if (rawSticker) {
      if (!this.stickerRepo) {
        throw new ValidationError([
          { field: 'sticker_id', message: 'Stiker tidak tersedia' },
        ]);
      }
      const catalog = typeof this.stickerRepo.findUsableByUser === 'function'
        ? await this.stickerRepo.findUsableByUser(rawSticker, input.userId)
        : await this.stickerRepo.findActiveById(rawSticker);
      if (!catalog) {
        throw new ValidationError([
          {
            field: 'sticker_id',
            message: 'Stiker tidak tersedia. Pilih ulang dari daftar.',
          },
        ]);
      }
      stickerId = catalog.id;
    }
    if (rawBody.length === 0 && !imageUrl && !stickerId) {
      throw new ValidationError([
        { field: 'body', message: 'Komentar, foto, atau stiker wajib diisi' },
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
        entityType: 'article_comment',
        requestId: input.requestId,
        minMeaningfulChars: 1,
      });
      const blocked = await this.blocklistRepo.listAllActiveWords();
      filtered = applyBlocklistFilter(body, blocked);
      bodyOriginal = filtered !== body ? body : null;
    }

    const parentId = await resolveCommentParentId({
      rawParentId: input.parentId,
      hostId: input.articleId,
      findParent: async (id) => {
        const p = await this.repo.findCommentById(id);
        return p ? { id: p.id, hostId: p.articleId, parentId: p.parentId, status: p.status } : null;
      },
    });
    const created = await this.repo.createComment({
      articleId: input.articleId,
      parentId,
      userId: input.userId,
      body: filtered,
      bodyOriginal,
      imageUrl,
      stickerId,
    });
    await this.auditRepo.record({
      userId: input.userId,
      action: 'create',
      entityType: 'article_comment',
      entityId: created.id,
      newData: { article_id: article.id, sticker_id: stickerId },
      requestId: input.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'article_comment_created',
      actorId: input.userId,
      targetId: created.id,
      dedupeKey: `article_comment:${created.id}`,
      payload: commentFeedPayload({
        body: created.body,
        stickerId,
        hasImage: Boolean(imageUrl),
      }),
    });
    await indexCommentHashtags(this.hashtags, created, created.createdAt);
    return created;
  }
}

export class UpdateArticleCommentUseCase {
  constructor(
    private readonly repo: ArticleRepository,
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
  }): Promise<ArticleComment> {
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
      entityType: 'article_comment',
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
      entityType: 'article_comment',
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

export class DeleteArticleCommentUseCase {
  constructor(
    private readonly repo: ArticleRepository,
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

export class TakedownArticleCommentUseCase {
  constructor(
    private readonly repo: ArticleRepository,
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
      entityType: 'article_comment',
      entityId: commentId,
    });
    await clearSocialHashtags(this.hashtags, 'comment', commentId);
  }
}

export class ToggleArticleBookmarkUseCase {
  constructor(private readonly repo: ArticleRepository) {}
  async execute(userId: string, articleId: string): Promise<boolean> {
    const exists = await this.repo.articleTargetExists(articleId);
    if (!exists) {
      throw new NotFoundError('ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan');
    }
    return this.repo.toggleBookmark(userId, articleId);
  }
}

// -------------------------------------------------------------- kontribusi

export interface SubmitContributionInput {
  userId: string;
  kind: 'new' | 'edit';
  articleId: string | null;
  payload: {
    title: string;
    excerpt: string;
    body_md: string;
    category_id: string;
    tags: string[];
    cover_url?: string | null;
    cover_ori?: string | null;
    source_url?: string | null;
    references_md?: string | null;
    related?: import('../../domain/entities/encyclopedia.entity').ArticleRelatedRef[];
  };
  requestId?: string | null;
}

export class SubmitArticleContributionUseCase {
  constructor(
    private readonly repo: ArticleRepository,
    private readonly auditRepo: AuditLogRepository,
    // blocklist tidak dipakai di submit (artikel dimoderasi manual);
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
        jenis: kind === 'edit' ? 'Ensiklopedia (perbaikan)' : 'Ensiklopedia',
        name: title.trim() || 'tanpa nama',
        userId,
        resubmit,
      });
    } catch {
      // Gagal kirim grup tidak membatalkan usulan.
    }
  }

  async execute(input: SubmitContributionInput): Promise<ArticleContribution> {
    await assertCanContribute(input.userId);
    validateArticlePayload(input.payload);

    // Quality gate isi (sama seperti komentar/pantun, tapi non-blocking
    // untuk artikel panjang: strike dicatat, teks tetap dinilai admin).
    await assertUgcTextQualityWithStrike(
      input.payload.title,
      {
        userId: input.userId,
        abuse: this.abuse,
        entityType: 'article_contribution',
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
        'Kategori artikel tidak ditemukan',
        [{ field: 'category_id', message: 'Pilih kategori yang valid' }],
      );
    }

    let article = null;
    let baseUpdatedAt: Date | null = null;
    let resolvedArticleId: string | null = null;
    if (input.kind === 'edit') {
      if (!input.articleId) {
        throw new BadRequestError(
          'VALIDATION_ERROR',
          'Usulan edit wajib menyebut artikel',
          [{ field: 'article_id', message: 'Artikel wajib dipilih' }],
        );
      }
      // Klien sering kirim slug dari URL; normalisasi ke ULID sebelum simpan.
      article =
        (await this.repo.findById(input.articleId)) ??
        (await this.repo.findBySlug(input.articleId));
      if (!article || article.status !== 'published') {
        throw new NotFoundError(
          'ARTICLE_NOT_FOUND',
          'Artikel tidak ditemukan atau sudah tidak tayang',
        );
      }
      resolvedArticleId = article.id;
      baseUpdatedAt = article.updatedAt ?? article.createdAt;
      if (await this.repo.hasActiveEditByOthers(resolvedArticleId, input.userId)) {
        throw new ConflictError(
          'CONTRIBUTION_CONFLICT',
          'Sudah ada usulan perubahan lain untuk artikel ini. Tunggu sampai diproses ya.',
        );
      }
    }

    const created = await this.repo.createContribution({
      userId: input.userId,
      kind: input.kind,
      articleId: resolvedArticleId,
      payload: input.payload,
      baseUpdatedAt,
    });
    await this.auditRepo.record({
      userId: input.userId,
      action: 'submit',
      entityType: 'article_contribution',
      entityId: created.id,
      newData: { kind: input.kind, article_id: resolvedArticleId },
      requestId: input.requestId ?? null,
    });
    await this.notifyGroup(input.userId, input.kind, input.payload.title);
    return created;
  }
}

/**
 * Update usulan milik pengusul selama belum diverifikasi
 * (`pending` atau `needs_revision`) - payload diganti in-place.
 * Alias historis: ResubmitArticleContributionUseCase (PATCH yang sama).
 */
export class UpdateArticleContributionUseCase {
  constructor(
    private readonly repo: ArticleRepository,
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
        jenis: kind === 'edit' ? 'Ensiklopedia (perbaikan)' : 'Ensiklopedia',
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
  }): Promise<ArticleContribution> {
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
    validateArticlePayload(input.payload);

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
      entityType: 'article_contribution',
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

/** @deprecated Pakai UpdateArticleContributionUseCase - nama lama untuk DI. */
export const ResubmitArticleContributionUseCase = UpdateArticleContributionUseCase;

export class ListMyArticleContributionsUseCase {
  constructor(private readonly repo: ArticleRepository) {}
  async execute(
    userId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CursorPage<ArticleContribution>> {
    return this.repo.listContributions({ userId, cursor, limit });
  }
}

export class ReviewArticleContributionUseCase {
  constructor(
    private readonly repo: ArticleRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly replaceRelated?: ReplaceContentLinksUseCase,
  ) {}

  private async syncRelated(
    articleId: string,
    related: SubmitContributionInput['payload']['related'],
    createdBy: string,
  ): Promise<void> {
    if (!this.replaceRelated) return;
    await applyRelatedFromContribution(this.replaceRelated, {
      anchorKind: 'article',
      anchorId: articleId,
      related,
      createdBy,
    });
  }

  async execute(input: {
    contributionId: string;
    decision: 'approve' | 'needs_revision' | 'reject';
    reviewerId: string;
    revisionNote?: string | null;
    rejectReasonCode?: string | null;
    rejectReasonText?: string | null;
    requestId?: string | null;
  }): Promise<ArticleContribution> {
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
      entityType: 'article_contribution',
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
    contribution: ArticleContribution,
    input: NonNullable<Parameters<ReviewArticleContributionUseCase['execute']>[0]>,
  ): Promise<ArticleContribution> {
    if (contribution.kind === 'edit') {
      return this.approveEdit(contribution, input);
    }
    // kind=new: buat artikel published langsung.
    const { CreateArticleUseCase } = await import('./article.use-cases');
    const creator = new CreateArticleUseCase(
      this.repo,
      this.auditRepo,
      this.activityEvents,
    );
    const article = await creator.execute({
      title: contribution.payload.title,
      excerpt: contribution.payload.excerpt,
      bodyMd: contribution.payload.body_md,
      categoryId: contribution.payload.category_id,
      tags: contribution.payload.tags,
      coverUrl: contribution.payload.cover_url ?? null,
      coverOri: contribution.payload.cover_ori ?? null,
      sourceUrl: contribution.payload.source_url ?? null,
      referencesMd: contribution.payload.references_md ?? null,
      authorUserId: contribution.userId,
      status: 'published',
      requestId: input.requestId,
    });
    const reviewed = await this.repo.setContributionStatus({
      id: contribution.id,
      status: 'approved',
      resultArticleId: article.id,
    });
    await this.syncRelated(
      article.id,
      contribution.payload.related,
      contribution.userId,
    );
    await this.auditRepo.record({
      userId: input.reviewerId,
      action: 'review:approve',
      entityType: 'article_contribution',
      entityId: contribution.id,
      newData: { status: 'approved', result_article_id: article.id },
      requestId: input.requestId ?? null,
    });
    if (!reviewed) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    return reviewed;
  }

  private async approveEdit(
    contribution: ArticleContribution,
    input: {
      reviewerId: string;
      requestId?: string | null;
    },
  ): Promise<ArticleContribution> {
    if (!contribution.articleId) {
      throw new BadRequestError(
        'CONTRIBUTION_NO_TARGET',
        'Usulan edit tanpa artikel target',
      );
    }
    const article = await this.repo.findById(contribution.articleId);
    if (!article) {
      throw new NotFoundError('ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan');
    }
    // Stale check: artikel berubah sejak usulan dibuat.
    const baseMs = contribution.baseUpdatedAt?.getTime();
    const currentMs = (article.updatedAt ?? article.createdAt).getTime();
    if (baseMs !== null && baseMs !== undefined && baseMs !== currentMs) {
      throw new ConflictError(
        'CONTRIBUTION_STALE',
        'Artikel sudah berubah sejak usulan dibuat. Tinjau ulang lalu setujui lagi.',
      );
    }
    const { UpdateArticleUseCase } = await import('./article.use-cases');
    const updater = new UpdateArticleUseCase(this.repo, this.auditRepo);
    await updater.execute(article.id, {
      title: contribution.payload.title,
      excerpt: contribution.payload.excerpt,
      bodyMd: contribution.payload.body_md,
      categoryId: contribution.payload.category_id,
      tags: contribution.payload.tags,
      coverUrl: contribution.payload.cover_url ?? null,
      coverOri: contribution.payload.cover_ori ?? null,
      sourceUrl: contribution.payload.source_url ?? null,
      referencesMd: contribution.payload.references_md ?? null,
      editorId: input.reviewerId,
      contributionId: contribution.id,
      changeNote: 'Terima usulan perubahan',
      requestId: input.requestId,
    });
    const reviewed = await this.repo.setContributionStatus({
      id: contribution.id,
      status: 'approved',
      resultArticleId: article.id,
    });
    await this.syncRelated(
      article.id,
      contribution.payload.related,
      contribution.userId,
    );
    await this.auditRepo.record({
      userId: input.reviewerId,
      action: 'review:approve',
      entityType: 'article_contribution',
      entityId: contribution.id,
      newData: { status: 'approved', result_article_id: article.id },
      requestId: input.requestId ?? null,
    });
    if (!reviewed) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Usulan tidak ditemukan');
    }
    return reviewed;
  }
}

export class ListArticleContributionsUseCase {
  constructor(private readonly repo: ArticleRepository) {}
  async execute(
    status: 'pending' | 'needs_revision' | 'approved' | 'rejected' | undefined,
    cursor: string | undefined,
    limit: number,
  ): Promise<CursorPage<ArticleContribution>> {
    return this.repo.listContributions({ status, cursor, limit });
  }
}

export type { NewArticleContributionInput };

const ARTICLE_CLAP_TITLE = 'Clap baru';

function articleClapBody(displayName: string, title: string): string {
  return `${displayName} memberi clap pada "${title}".`;
}

/**
 * Set clap user pada artikel (0..50). Saat count naik, inbox + push ke
 * author hanya untuk clap pertama user itu pada artikel (per user, bukan per
 * clap; best-effort). Push di-throttle per author lewat gate opsional.
 */
export class SetArticleClapCountUseCase {
  constructor(
    private readonly repo: ArticleRepository,
    private readonly userRepo?: Pick<UserRepository, 'findById'>,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly pushCooldown?: Pick<
      WordVotePushCooldownGate,
      'maySend' | 'touchAfterSend'
    >,
  ) {}

  async execute(
    userId: string,
    articleId: string,
    count: number,
  ): Promise<{ count: number; clap_total: number }> {
    const exists = await this.repo.articleTargetExists(articleId);
    if (!exists) {
      throw new NotFoundError('ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan');
    }
    const previous = await this.repo.getUserClapCount(userId, articleId);
    const safe = Math.min(50, Math.max(0, Math.floor(count)));
    const result = await this.repo.setClapCount(userId, articleId, safe);

    if (safe > previous) {
      await this.notifyAuthor({
        actorId: userId,
        articleId,
        newCount: safe,
      });
    }

    return { count: result.myCount, clap_total: result.clapTotal };
  }

  private async notifyAuthor(input: {
    actorId: string;
    articleId: string;
    newCount: number;
  }): Promise<void> {
    try {
      const article = await this.repo.findById(input.articleId);
      if (!article) return;
      if (article.authorUserId === input.actorId) return;
      if (
        article.authorUserId === ANONIM_USER_ID ||
        article.authorUserId === CSV_IMPORTER_USER_ID
      ) {
        return;
      }

      let displayName = 'Seseorang';
      if (this.userRepo) {
        const actor = await this.userRepo.findById(input.actorId);
        if (actor) {
          displayName = actor.displayName?.trim() || actor.username;
        }
      }

      const title = ARTICLE_CLAP_TITLE;
      const body = articleClapBody(displayName, article.title.trim() || 'artikel');

      // Sekali per clapper per artikel (#345): target_id komposit + insert
      // do-nothing. Clap berikutnya / re-clap dari 0 = baris ada = tanpa push.
      let isFirstClap = true;
      if (this.inbox) {
        isFirstClap = await this.inbox.executeIfNew({
          userId: article.authorUserId,
          type: 'article_clap',
          targetKind: 'article',
          targetId: `${article.id}:${input.actorId}`,
          actorId: input.actorId,
          title,
          body,
          actionKind: 'article',
          actionValue: article.slug,
        });
      }

      if (this.notifyUser && isFirstClap) {
        const maySend =
          !this.pushCooldown || (await this.pushCooldown.maySend(article.authorUserId));
        if (maySend) {
          await this.notifyUser.execute({
            userId: article.authorUserId,
            title,
            body,
            actorId: input.actorId,
            data: {
              type: 'article_clap',
              target_kind: 'article',
              target_id: article.id,
              action_kind: 'article',
              action_value: article.slug,
            },
          });
          await this.pushCooldown?.touchAfterSend(article.authorUserId);
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'article clap notify failed',
          article_id: input.articleId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

