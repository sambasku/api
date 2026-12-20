import {
  buildCommentEditHistoryWire,
  resolveCommentParentId,
} from '@/shared/comment/comment-threading';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import {
  clearSocialHashtags,
  indexCommentHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';
import type { StickerRepository } from '@/modules/sticker/domain/repositories/sticker.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { commentFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import { prepareEntityCommentCreate } from '@/shared/comment/prepare-entity-comment-create';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { WordCommentPushCooldownGate } from '@/modules/notification/application/use-cases/word-comment-push-cooldown-gate';
import { resolveDiscussionNotifyRecipients } from '@/modules/comment/application/utils/resolve-discussion-notify-recipients';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { WelcomeComment } from '../../domain/entities/welcome-comment.entity';
import type { WelcomeCommentRepository } from '../../domain/repositories/welcome-comment.repository';

const SNIPPET_MAX = 80;
const REPLY_TITLE = 'Sapaan baru';

function truncateSnippet(text: string, max = SNIPPET_MAX): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}...`;
}

export class ListWelcomeCommentsUseCase {
  constructor(private readonly repo: WelcomeCommentRepository) {}

  async execute(
    joinedUserId: string,
    cursor: string | undefined,
    limit: number,
    viewerId?: string | null,
  ): Promise<CursorPage<WelcomeComment>> {
    return this.repo.listComments(joinedUserId, {
      status: 'published',
      cursor,
      limit,
      viewerId,
    });
  }

  async getEditHistory(commentId: string) {
    const comment = await this.repo.findCommentById(commentId);
    if (!comment) {
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Sapaan tidak ditemukan');
    }
    const revisions = await this.repo.listCommentRevisions(commentId);
    return buildCommentEditHistoryWire(comment, revisions);
  }
}

export class CreateWelcomeCommentUseCase {
  constructor(
    private readonly repo: WelcomeCommentRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly userRepo: UserRepository,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly stickerRepo?: StickerRepository,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly pushCooldown?: WordCommentPushCooldownGate,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(input: {
    joinedUsername: string;
    parentId?: string | null;
    userId: string;
    body?: string;
    stickerId?: string | null;
    requestId?: string | null;
  }): Promise<WelcomeComment> {
    await assertCanContribute(input.userId);
    const joined = await this.userRepo.findByUsername(input.joinedUsername);
    if (!joined || joined.deletedAt) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'Pengguna tidak ditemukan atau sudah tidak aktif',
      );
    }
    const exists = await this.repo.joinedUserExists(joined.id);
    if (!exists) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'Pengguna tidak ditemukan atau sudah tidak aktif',
      );
    }
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        input.userId,
        joined.id,
      );
    }

    const prepared = await prepareEntityCommentCreate({
      userId: input.userId,
      requestId: input.requestId,
      entityType: 'welcome_comment',
      body: input.body,
      stickerId: input.stickerId,
      stickerRepo: this.stickerRepo,
      blocklistRepo: this.blocklistRepo,
      abuse: this.abuse,
    });
    let parentAuthorUserId: string | null = null;
    const parentId = await resolveCommentParentId({
      rawParentId: input.parentId,
      hostId: joined.id,
      findParent: async (id) => {
        const p = await this.repo.findCommentById(id);
        if (p) parentAuthorUserId = p.userId;
        return p
          ? {
              id: p.id,
              hostId: p.joinedUserId,
              parentId: p.parentId,
              status: p.status,
            }
          : null;
      },
    });
    const created = await this.repo.createComment({
      joinedUserId: joined.id,
      parentId,
      userId: input.userId,
      body: prepared.body,
      bodyOriginal: prepared.bodyOriginal,
      stickerId: prepared.stickerId,
    });
    await this.auditRepo.record({
      userId: input.userId,
      action: 'create',
      entityType: 'welcome_comment',
      entityId: created.id,
      newData: {
        joined_user_id: joined.id,
        sticker_id: prepared.stickerId,
      },
      requestId: input.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'welcome_comment_created',
      actorId: input.userId,
      targetId: created.id,
      dedupeKey: `welcome_comment:${created.id}`,
      payload: commentFeedPayload({
        body: created.body,
        stickerId: prepared.stickerId,
      }),
    });

    await this.notifyRecipients({
      joinedUserId: joined.id,
      joinedUsername: joined.username,
      joinedDisplayName: joined.displayName?.trim() || joined.username,
      parentAuthorUserId,
      actorId: input.userId,
      commentBody:
        created.body || (prepared.stickerId ? 'mengirim stiker' : ''),
    });

    await indexCommentHashtags(this.hashtags, created, created.createdAt);
    return created;
  }

  private async notifyRecipients(input: {
    joinedUserId: string;
    joinedUsername: string;
    joinedDisplayName: string;
    parentAuthorUserId: string | null;
    actorId: string;
    commentBody: string;
  }): Promise<void> {
    if (!this.inbox && !this.notifyUser) return;

    try {
      const recipientIds = resolveDiscussionNotifyRecipients({
        actorId: input.actorId,
        ownerUserId: input.joinedUserId,
        parentAuthorUserId: input.parentAuthorUserId,
      });
      if (recipientIds.length === 0) return;

      let actorName = 'Seseorang';
      const actor = await this.userRepo.findById(input.actorId);
      if (actor) actorName = actor.displayName?.trim() || actor.username;

      const topic = truncateSnippet(input.joinedDisplayName || 'warga baru');
      const snippet = truncateSnippet(input.commentBody || 'Sapaan baru');
      const body = `${actorName} menyapa di "${topic}": ${snippet}`;

      for (const userId of recipientIds) {
        if (this.inbox) {
          await this.inbox.execute({
            userId,
            type: 'welcome_comment',
            targetKind: 'welcome',
            targetId: input.joinedUsername,
            actorId: input.actorId,
            title: REPLY_TITLE,
            body,
            refreshOnConflict: true,
            actionKind: 'welcome',
            actionValue: input.joinedUsername,
          });
        }
        if (this.notifyUser) {
          const maySend =
            !this.pushCooldown || (await this.pushCooldown.maySend(userId));
          if (maySend) {
            await this.notifyUser.execute({
              userId,
              title: REPLY_TITLE,
              body,
              actorId: input.actorId,
              data: {
                type: 'welcome_comment',
                target_kind: 'welcome',
                target_id: input.joinedUsername,
                action_kind: 'welcome',
                action_value: input.joinedUsername,
              },
            });
            if (input.actorId !== userId) {
              await this.pushCooldown?.touchAfterSend(userId);
            }
          }
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'welcome comment notify failed',
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class UpdateWelcomeCommentUseCase {
  constructor(
    private readonly repo: WelcomeCommentRepository,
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
  }): Promise<WelcomeComment> {
    await assertCanContribute(input.userId);
    const existing = await this.repo.findCommentById(input.commentId);
    if (!existing || existing.status !== 'published') {
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Sapaan tidak ditemukan');
    }
    if (existing.userId !== input.userId) {
      throw new ForbiddenError(
        'COMMENT_NOT_OWNER',
        'Kamu hanya bisa mengubah sapaan sendiri',
      );
    }
    const body = input.body.trim();
    if (body.length === 0 || body.length > 1000) {
      throw new BadRequestError('VALIDATION_ERROR', 'Sapaan 1-1000 karakter', [
        { field: 'body', message: 'Sapaan antara 1 sampai 1000 karakter' },
      ]);
    }
    await assertUgcTextQualityWithStrike(body, {
      userId: input.userId,
      abuse: this.abuse,
      entityType: 'welcome_comment',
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
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Sapaan tidak ditemukan');
    }
    await this.auditRepo.record({
      userId: input.userId,
      action: 'update',
      entityType: 'welcome_comment',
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

export class DeleteWelcomeCommentUseCase {
  constructor(
    private readonly repo: WelcomeCommentRepository,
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
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Sapaan tidak ditemukan');
    }
    await clearSocialHashtags(this.hashtags, 'comment', commentId);
  }
}

export class TakedownWelcomeCommentUseCase {
  constructor(
    private readonly repo: WelcomeCommentRepository,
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
      throw new NotFoundError('COMMENT_NOT_FOUND', 'Sapaan tidak ditemukan');
    }
    await this.auditRepo.record({
      userId: actorId,
      action: 'takedown',
      entityType: 'welcome_comment',
      entityId: commentId,
    });
    await clearSocialHashtags(this.hashtags, 'comment', commentId);
  }
}
