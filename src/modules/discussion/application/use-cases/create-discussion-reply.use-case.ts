import { ConflictError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import { extractMentions } from '@/modules/comment/application/utils/extract-mentions';
import { findMentionableUsers } from '@/modules/user/application/utils/find-mentionable-users';
import { resolveDiscussionNotifyRecipients } from '@/modules/comment/application/utils/resolve-discussion-notify-recipients';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { DiscussionReplyPushCooldownGate } from '@/modules/notification/application/use-cases/discussion-reply-push-cooldown-gate';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { isHeavyCensor } from '@/shared/moderation/assert-ugc-text-quality';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import {
  RecordAbuseSignalUseCase,
  safeRecordAbuseSignal,
} from '@/shared/moderation/record-abuse-signal.use-case';
import type { StickerRepository } from '@/modules/sticker/domain/repositories/sticker.repository';
import type { DiscussionReply } from '../../domain/entities/discussion.entity';
import type { DiscussionRepository } from '../../domain/repositories/discussion.repository';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import {
  indexSocialHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';

export interface CreateDiscussionReplyCommand {
  discussionId: string;
  userId: string;
  body: string;
  stickerId?: string | null;
  requestId?: string | null;
}

const SNIPPET_MAX = 80;
const REPLY_TITLE = 'Balasan baru';
const DISCUSSION_MENTION_TITLE = 'Kamu disebut di diskusi';
const STICKER_SNIPPET = 'mengirim stiker';

function truncateSnippet(text: string, max = SNIPPET_MAX): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}...`;
}

function replyNotifyBody(displayName: string, topicLabel: string, snippet: string): string {
  return `${displayName} juga membalas di "${topicLabel}": ${snippet}`;
}

/**
 * Balasan Ruang Diskusi (post-moderation + blocklist).
 * Setelah create: inbox + push ke pemilik thread + peserta sebelumnya
 * (best-effort). Push memakai cooldown Skip per user (setting yang sama
 * dengan komentar kosakata, channel terpisah).
 */
export class CreateDiscussionReplyUseCase {
  constructor(
    private readonly repo: DiscussionRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: CommentBlocklistRepository,
    private readonly userRepo?: UserRepository,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly pushCooldown?: DiscussionReplyPushCooldownGate,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly stickerRepo?: StickerRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(cmd: CreateDiscussionReplyCommand): Promise<DiscussionReply> {
    await assertCanContribute(cmd.userId);

    const raw = cmd.body?.trim() ?? '';
    const rawSticker = cmd.stickerId?.trim() ?? '';
    let stickerId: string | null = null;
    if (rawSticker) {
      if (!this.stickerRepo) {
        throw new ValidationError([
          { field: 'sticker_id', message: 'Stiker tidak tersedia' },
        ]);
      }
      const catalog = typeof this.stickerRepo.findUsableByUser === 'function'
        ? await this.stickerRepo.findUsableByUser(rawSticker, cmd.userId)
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
    if (raw.length === 0 && !stickerId) {
      throw new ValidationError([
        { field: 'body', message: 'Balasan atau stiker wajib diisi' },
      ]);
    }
    if (raw.length > 500) {
      throw new ValidationError([{ field: 'body', message: 'Balasan maksimal 500 karakter' }]);
    }

    let body = raw;
    if (raw.length > 0) {
      body = await assertUgcTextQualityWithStrike(raw, {
        userId: cmd.userId,
        abuse: this.abuse,
        entityType: 'discussion_reply',
        requestId: cmd.requestId,
      });
    }

    const discussion = await this.repo.findById(cmd.discussionId);
    if (!discussion) {
      throw new NotFoundError('DISCUSSION_NOT_FOUND', 'Diskusi tidak ditemukan');
    }
    if (discussion.status !== 'published') {
      throw new ConflictError(
        'DISCUSSION_NOT_PUBLISHED',
        'Balasan hanya bisa ditambahkan pada diskusi yang sudah tayang',
      );
    }
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        cmd.userId,
        discussion.userId,
      );
    }

    const blocked = await this.blocklistRepo.listAllActiveWords();
    const filteredBody =
      body.length > 0 ? applyBlocklistFilter(body, blocked) : '';
    const wasFiltered = body.length > 0 && filteredBody !== body;

    const reply = await this.repo.createReply({
      discussionId: cmd.discussionId,
      userId: cmd.userId,
      body: filteredBody,
      bodyOriginal: wasFiltered ? body : null,
      stickerId,
    });

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'discussion_reply',
      entityId: reply.id,
      newData: {
        discussion_id: cmd.discussionId,
        status: 'published',
        censored: wasFiltered,
        sticker_id: stickerId,
      },
      requestId: cmd.requestId ?? null,
    });

    if (wasFiltered && isHeavyCensor(body, filteredBody)) {
      await safeRecordAbuseSignal(this.abuse, {
        userId: cmd.userId,
        signal: 'heavy_censor',
        entityType: 'discussion_reply',
        entityId: reply.id,
        requestId: cmd.requestId,
      });
    }

    const notifiedRecipientIds = await this.notifyThreadParticipants({
      discussionId: cmd.discussionId,
      topicBody: discussion.body,
      ownerUserId: discussion.userId,
      actorId: cmd.userId,
      replyBody: reply.body,
      hasSticker: Boolean(stickerId),
    });

    await this.notifyMentionedUsers({
      discussionId: cmd.discussionId,
      topicBody: discussion.body,
      actorId: cmd.userId,
      replyBody: reply.body,
      // Peserta yang sudah dapat notif balasan tidak dikirimi notif mention
      // (dulu dobel: discussion_reply + discussion_mention, issue #198).
      excludeUserIds: new Set(notifiedRecipientIds),
    });

    const stored = (await this.repo.findReplyById(reply.id)) ?? reply;
    await indexSocialHashtags(this.hashtags, {
      sourceKind: 'discussion_reply',
      sourceId: stored.id,
      authorId: stored.userId,
      body: stored.body,
      createdAt: stored.createdAt,
    });
    return stored;
  }

  /**
   * Mention (@username) di balasan diskusi: tipe `discussion_mention`.
   * Inbox refreshOnConflict = false (tidak menimpa notif balasan),
   * push TANPA cooldown (sinyal kuat).
   * Penerima yang sudah dapat notif balasan di-skip lewat `excludeUserIds`
   * supaya tidak dobel (issue #198).
   */
  private async notifyMentionedUsers(input: {
    discussionId: string;
    topicBody: string | null;
    actorId: string;
    replyBody: string;
    excludeUserIds: ReadonlySet<string>;
  }): Promise<void> {
    if (!this.inbox && !this.notifyUser) return;
    if (!this.userRepo) return;

    try {
      const usernames = extractMentions(input.replyBody);
      if (usernames.length === 0) return;

      const mentioned = await findMentionableUsers(
        (names) => this.userRepo!.findMentionableByUsernames(names),
        usernames,
      );
      if (mentioned.length === 0) return;

      let actorName = 'Seseorang';
      const actor = await this.userRepo.findById(input.actorId);
      if (actor) actorName = actor.displayName?.trim() || actor.username;

      const topicLabel = truncateSnippet(input.topicBody?.trim() || 'Ruang Diskusi');
      const snippet = truncateSnippet(input.replyBody);
      const body = `${actorName} menyebutmu di diskusi "${topicLabel}": ${snippet}`;

      for (const user of mentioned) {
        if (user.id === input.actorId) continue;
        if (input.excludeUserIds.has(user.id)) continue;

        if (this.inbox) {
          await this.inbox.execute({
            userId: user.id,
            type: 'discussion_mention',
            targetKind: 'discussion',
            targetId: input.discussionId,
            actorId: input.actorId,
            title: DISCUSSION_MENTION_TITLE,
            body,
            refreshOnConflict: false,
            actionKind: 'discussion',
            actionValue: input.discussionId,
          });
        }
        if (this.notifyUser) {
          // Push mention tanpa cooldown.
          await this.notifyUser.execute({
            userId: user.id,
            title: DISCUSSION_MENTION_TITLE,
            body,
            actorId: input.actorId,
            data: {
              type: 'discussion_mention',
              target_kind: 'discussion',
              target_id: input.discussionId,
              action_kind: 'discussion',
              action_value: input.discussionId,
            },
          });
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'discussion mention notify failed',
          discussion_id: input.discussionId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }

  private async notifyThreadParticipants(input: {
    discussionId: string;
    topicBody: string | null;
    ownerUserId: string;
    actorId: string;
    replyBody: string;
    hasSticker?: boolean;
  }): Promise<string[]> {
    if (!this.inbox && !this.notifyUser) return [];

    try {
      const priorReplierIds = await this.repo.listDistinctReplierUserIds(input.discussionId);
      const recipientIds = resolveDiscussionNotifyRecipients({
        actorId: input.actorId,
        ownerUserId: input.ownerUserId,
        priorParticipantIds: priorReplierIds,
      });
      if (recipientIds.length === 0) return [];

      let displayName = 'Seseorang';
      if (this.userRepo) {
        const actor = await this.userRepo.findById(input.actorId);
        if (actor) {
          displayName = actor.displayName?.trim() || actor.username;
        }
      }

      const topicLabel = truncateSnippet(input.topicBody?.trim() || 'Ruang Diskusi');
      const snippet =
        input.replyBody.trim().length > 0
          ? truncateSnippet(input.replyBody)
          : input.hasSticker
            ? STICKER_SNIPPET
            : truncateSnippet(input.replyBody);
      const body = replyNotifyBody(displayName, topicLabel, snippet);
      const title = REPLY_TITLE;

      for (const userId of recipientIds) {
        if (this.inbox) {
          await this.inbox.execute({
            userId,
            type: 'discussion_reply',
            targetKind: 'discussion',
            targetId: input.discussionId,
            actorId: input.actorId,
            title,
            body,
            refreshOnConflict: true,
            actionKind: 'discussion',
            actionValue: input.discussionId,
          });
        }
        if (this.notifyUser) {
          const maySend =
            !this.pushCooldown || (await this.pushCooldown.maySend(userId));
          if (maySend) {
            await this.notifyUser.execute({
              userId,
              title,
              body,
              actorId: input.actorId,
              data: {
                type: 'discussion_reply',
                target_kind: 'discussion',
                target_id: input.discussionId,
                action_kind: 'discussion',
                action_value: input.discussionId,
              },
            });
            if (input.actorId !== userId) {
              await this.pushCooldown?.touchAfterSend(userId);
            }
          }
        }
      }
      return recipientIds;
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'discussion reply notify failed',
          discussion_id: input.discussionId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return [];
    }
  }
}
