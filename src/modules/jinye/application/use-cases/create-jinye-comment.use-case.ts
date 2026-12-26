import { NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import type { StickerRepository } from '@/modules/sticker/domain/repositories/sticker.repository';
import type { JinyeComment, JinyeImage } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import { isTrustedJinyeImage } from '../utils/jinye-image-trust';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { commentFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import { resolveDiscussionNotifyRecipients } from '@/modules/comment/application/utils/resolve-discussion-notify-recipients';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { AnswerJinyeAskUseCase } from './answer-jinye-ask.use-case';
import { jinyeAskLemmaForAnswer } from '../utils/jinye-ask-lemma-guard';
import {
  indexCommentHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';

const MAX_BODY = 500;
const MAX_IMAGES = 4;
const SNIPPET_MAX = 80;
const REPLY_TITLE = 'Balasan Jinye baru';
const REPLY_TITLE_OWNER = 'Balasan Jimu baru';
const STICKER_SNIPPET = 'mengirim stiker';

function truncateSnippet(text: string, max = SNIPPET_MAX): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}...`;
}

export interface CreateJinyeCommentCommand {
  jinyeId: string;
  userId: string;
  body?: string | null;
  parentId?: string | null;
  images?: JinyeImage[];
  stickerId?: string | null;
  asAnswer?: boolean;
  roles?: string[];
  requestId?: string | null;
}

export class CreateJinyeCommentUseCase {
  constructor(
    private readonly repo: JinyeRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: Pick<
      CommentBlocklistRepository,
      'listAllActiveWords'
    >,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly userRepo?: UserRepository,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly stickerRepo?: StickerRepository,
    /** IMAGEKIT_URL_ENDPOINT: host ImageKit lama yang masih diterima. */
    private readonly imageKitEndpoint?: string,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly answerAsk?: AnswerJinyeAskUseCase,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(
    cmd: CreateJinyeCommentCommand,
  ): Promise<JinyeComment & { answerVerified?: boolean | null }> {
    await assertCanContribute(cmd.userId);

    const jinye = await this.repo.findById(cmd.jinyeId);
    if (!jinye || jinye.status !== 'published') {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        cmd.userId,
        jinye.userId,
      );
    }

    let parentId: string | null = cmd.parentId?.trim() || null;
    let parentAuthorUserId: string | null = null;
    if (parentId) {
      const parent = await this.repo.findCommentById(parentId);
      if (
        !parent ||
        parent.jinyeId !== cmd.jinyeId ||
        parent.status !== 'published'
      ) {
        throw new NotFoundError(
          'JINYE_COMMENT_NOT_FOUND',
          'Komentar induk tidak ditemukan',
        );
      }
      if (parent.parentId) {
        throw new ValidationError([
          {
            field: 'parent_id',
            message: 'Balasan hanya 1 tingkat. Balas ke komentar utama saja ya.',
          },
        ]);
      }
      parentAuthorUserId = parent.userId;
    }

    let body = (cmd.body ?? '').trim();
    if (body.length > MAX_BODY) {
      throw new ValidationError([
        { field: 'body', message: `Teks maksimal ${MAX_BODY} karakter` },
      ]);
    }

    const images = (cmd.images ?? []).slice(0, MAX_IMAGES);
    if ((cmd.images?.length ?? 0) > MAX_IMAGES) {
      throw new ValidationError([
        { field: 'images', message: 'Lampiran tidak boleh lebih dari 4 foto' },
      ]);
    }
    for (const img of images) {
      if (!isTrustedJinyeImage(img, this.imageKitEndpoint)) {
        throw new ValidationError([
          {
            field: 'images',
            message: 'Foto tidak valid. Unggah ulang dari aplikasi ya.',
          },
        ]);
      }
    }

    const rawSticker = cmd.stickerId?.trim() ?? '';
    if (rawSticker && images.length > 0) {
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

    if (!body && images.length === 0 && !stickerId) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Isi teks, foto, atau stiker dulu ya.',
        },
      ]);
    }

    let bodyOriginal: string | null = null;
    if (body) {
      const quality = await assertUgcTextQualityWithStrike(body, {
        userId: cmd.userId,
        abuse: this.abuse,
        entityType: 'jinye_comment',
        requestId: cmd.requestId,
        field: 'body',
        minMeaningfulChars: 1,
      });
      const blocked = await this.blocklistRepo.listAllActiveWords();
      const filtered = applyBlocklistFilter(quality, blocked);
      if (filtered !== quality) {
        bodyOriginal = quality;
      }
      body = filtered;
    }

    const answering = cmd.asAnswer === true && !!jinye.askLemma;
    const answerLemma = jinyeAskLemmaForAnswer(jinye);
    if (answering) {
      if (!this.answerAsk) {
        throw new ValidationError([
          { field: 'as_answer', message: 'Jawaban arti belum aktif.' },
        ]);
      }
      await this.answerAsk.assertReady({
        jinyeId: cmd.jinyeId,
        userId: cmd.userId,
        lemma: answerLemma,
        body,
        parentId,
        hasSticker: !!stickerId,
        hasImages: images.length > 0,
      });
    }

    const created = await this.repo.createComment({
      jinyeId: cmd.jinyeId,
      parentId,
      userId: cmd.userId,
      body,
      bodyOriginal,
      stickerId,
      images: images.map((i) => ({
        url: i.url.trim(),
        providerFileId: i.providerFileId.trim(),
        // Auto-tayang: staging URL langsung jadi public (post-moderation).
        publicUrl: i.url.trim(),
        contentWarnings: [],
      })),
    });

    await this.repo.incrementPublishedCommentCount(cmd.jinyeId, 1);

    let answerVerified: boolean | null = null;
    if (answering && this.answerAsk) {
      try {
        const linked = await this.answerAsk.commit({
          jinyeId: cmd.jinyeId,
          commentId: created.id,
          userId: cmd.userId,
          roles: cmd.roles ?? [],
          lemma: answerLemma,
          body,
          requestId: cmd.requestId,
        });
        answerVerified = linked.isVerified;
      } catch (err) {
        await this.repo.removeFreshComment?.(created.id);
        throw err;
      }
    }

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'jinye_comment',
      entityId: created.id,
      newData: {
        jinye_id: cmd.jinyeId,
        parent_id: parentId,
        has_images: created.images.length > 0,
        sticker_id: stickerId,
      },
      requestId: cmd.requestId ?? null,
    });

    await this.activityEvents?.safe({
      kind: 'jinye_comment_created',
      actorId: cmd.userId,
      targetId: created.id,
      dedupeKey: `jinye_comment:${created.id}`,
      payload: commentFeedPayload({
        body: created.body,
        stickerId,
        hasImage: created.images.length > 0,
      }),
    });

    await this.notifyRecipients({
      jinyeId: cmd.jinyeId,
      jinyeOwnerId: jinye.userId,
      parentAuthorUserId,
      jinyeBody: jinye.body,
      actorId: cmd.userId,
      commentBody:
        created.body ||
        (created.images.length > 0
          ? 'Foto'
          : stickerId
            ? STICKER_SNIPPET
            : ''),
    });

    await indexCommentHashtags(this.hashtags, created, created.createdAt);
    return answerVerified == null ? created : { ...created, answerVerified };
  }

  /** Best-effort: owner Jinye + penulis komentar induk bila balasan. */
  private async notifyRecipients(input: {
    jinyeId: string;
    jinyeOwnerId: string;
    parentAuthorUserId: string | null;
    jinyeBody: string;
    actorId: string;
    commentBody: string;
  }): Promise<void> {
    if (!this.inbox && !this.notifyUser) return;

    try {
      const recipientIds = resolveDiscussionNotifyRecipients({
        actorId: input.actorId,
        ownerUserId: input.jinyeOwnerId,
        parentAuthorUserId: input.parentAuthorUserId,
      });
      if (recipientIds.length === 0) return;

      let actorName = 'Seseorang';
      if (this.userRepo) {
        const actor = await this.userRepo.findById(input.actorId);
        if (actor) actorName = actor.displayName?.trim() || actor.username;
      }

      const topic = truncateSnippet(input.jinyeBody || 'Jinye');
      const snippet = truncateSnippet(input.commentBody || 'Balasan baru');
      const body = `${actorName} juga membalas di "${topic}": ${snippet}`;

      for (const userId of recipientIds) {
        const title =
          userId === input.jinyeOwnerId ? REPLY_TITLE_OWNER : REPLY_TITLE;
        if (this.inbox) {
          await this.inbox.execute({
            userId,
            type: 'jinye_comment',
            targetKind: 'jinye',
            targetId: input.jinyeId,
            actorId: input.actorId,
            title,
            body,
            refreshOnConflict: true,
            actionKind: 'jinye',
            actionValue: input.jinyeId,
          });
        }
        if (this.notifyUser) {
          await this.notifyUser.execute({
            userId,
            title,
            body,
            actorId: input.actorId,
            data: {
              type: 'jinye_comment',
              target_kind: 'jinye',
              target_id: input.jinyeId,
              action_kind: 'jinye',
              action_value: input.jinyeId,
            },
          });
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'jinye comment notify failed',
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}
