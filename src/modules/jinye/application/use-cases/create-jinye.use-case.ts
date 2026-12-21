import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import { extractMentions } from '@/modules/comment/application/utils/extract-mentions';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { findMentionableUsers } from '@/modules/user/application/utils/find-mentionable-users';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { jinyeFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import { RateLimitedError, ValidationError } from '@/shared/errors/app-error';
import type { Jinye, JinyeImage } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import { isTrustedJinyeImage } from '../utils/jinye-image-trust';
import {
  JINYE_CREATE_QUOTA_MS,
  isJinyeCreateQuotaEnforced,
  jinyeCreateQuotaLimited,
} from '../utils/jinye-quota';
import { normalizeJinyeHexColor } from '../../domain/jinye-hex-color';
import {
  indexJinyeHashtags,
  jinyeHashtagText,
  type JinyeHashtagIndex,
} from '../utils/index-jinye-hashtags';
import {
  buildJinyeAskCensorTerms,
  censorJinyeAskLemma,
  type JinyeAskLemmaLookup,
} from '../utils/jinye-ask-lemma-guard';

const MAX_BODY = 500;
const MAX_IMAGES = 4;
const SNIPPET_MAX = 80;
const JINYE_MENTION_TITLE = 'Kamu disebut di Jinye';

function truncateSnippet(text: string, max = SNIPPET_MAX): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}...`;
}

export interface CreateJinyeCommand {
  userId: string;
  body?: string | null;
  images?: JinyeImage[];
  /** Voice-only: create dulu, client segera POST /:id/audio. */
  hasPendingAudio?: boolean;
  canvasColor?: string | null;
  textColor?: string | null;
  askLemma?: string | null;
  requestId?: string | null;
}

export class CreateJinyeUseCase {
  constructor(
    private readonly repo: JinyeRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly blocklistRepo: Pick<
      CommentBlocklistRepository,
      'listAllActiveWords'
    >,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: {
      safe: (cmd: {
        kind: 'jinye_created';
        actorId: string;
        targetId: string;
        dedupeKey: string;
        payload?: string | null;
      }) => Promise<void>;
    },
    /** IMAGEKIT_URL_ENDPOINT: host ImageKit lama yang masih diterima. */
    private readonly imageKitEndpoint?: string,
    private readonly userRepo?: Pick<
      UserRepository,
      'findById' | 'findMentionableByUsernames'
    >,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly hashtags?: JinyeHashtagIndex,
    private readonly askLemmaLookup?: JinyeAskLemmaLookup,
  ) {}

  async execute(cmd: CreateJinyeCommand): Promise<Jinye> {
    await assertCanContribute(cmd.userId);

    if (isJinyeCreateQuotaEnforced()) {
      const lastAt = await this.repo.findLatestCreatedAtByUser(cmd.userId);
      if (lastAt) {
        const elapsed = Date.now() - lastAt.getTime();
        if (elapsed < JINYE_CREATE_QUOTA_MS) {
          const limited = jinyeCreateQuotaLimited(elapsed);
          throw new RateLimitedError(limited.message, limited.retryAfterSeconds);
        }
      }
    }

    const rawAskLemma = cmd.askLemma?.trim() || null;
    if (rawAskLemma && (rawAskLemma.length > 80 || /[\r\n]/.test(rawAskLemma))) {
      throw new ValidationError([
        { field: 'ask_lemma', message: 'Tulis satu kata, maksimal 80 karakter.' },
      ]);
    }

    let storedAskLemma: string | null = null;
    let body = rawAskLemma ?? (cmd.body ?? '').trim();
    if (body.length > MAX_BODY) {
      throw new ValidationError([
        { field: 'body', message: `Teks maksimal ${MAX_BODY} karakter` },
      ]);
    }

    let canvasColor: string | null = null;
    if (cmd.canvasColor != null && cmd.canvasColor !== '') {
      const normalized = normalizeJinyeHexColor(cmd.canvasColor);
      if (!normalized) {
        throw new ValidationError([
          { field: 'canvas_color', message: 'Warna latar tidak valid' },
        ]);
      }
      canvasColor = normalized;
    }

    let textColor: string | null = null;
    if (cmd.textColor != null && cmd.textColor !== '') {
      const normalized = normalizeJinyeHexColor(cmd.textColor);
      if (!normalized) {
        throw new ValidationError([
          { field: 'text_color', message: 'Warna teks tidak valid' },
        ]);
      }
      textColor = normalized;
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

    if (rawAskLemma && (images.length > 0 || cmd.hasPendingAudio)) {
      throw new ValidationError([
        {
          field: 'ask_lemma',
          message: 'Tanya arti tidak bisa digabung dengan foto atau suara.',
        },
      ]);
    }

    if (!body && images.length === 0 && !cmd.hasPendingAudio) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Isi teks, foto, atau rekaman suara dulu ya.',
        },
      ]);
    }

    let bodyOriginal: string | null = null;
    if (body) {
      const quality = await assertUgcTextQualityWithStrike(body, {
        userId: cmd.userId,
        abuse: this.abuse,
        entityType: 'jinye',
        requestId: cmd.requestId,
        field: rawAskLemma ? 'ask_lemma' : 'body',
        minMeaningfulChars: rawAskLemma ? 1 : 2,
      });
      const blocked = await this.blocklistRepo.listAllActiveWords();
      if (rawAskLemma) {
        if (!this.askLemmaLookup) {
          throw new ValidationError([
            {
              field: 'ask_lemma',
              message: 'Tanya arti belum tersedia. Coba lagi nanti ya.',
            },
          ]);
        }
        const wordMeta =
          await this.askLemmaLookup.findActiveLemmaForCensor(quality);
        const terms = buildJinyeAskCensorTerms(blocked, quality, wordMeta);
        const censored = censorJinyeAskLemma(quality, terms);
        body = censored.filtered;
        storedAskLemma = censored.filtered;
        bodyOriginal = censored.bodyOriginal;
      } else {
        const filtered = applyBlocklistFilter(quality, blocked);
        if (filtered !== quality) {
          bodyOriginal = quality;
        }
        body = filtered;
      }
    }

    const created = await this.repo.create({
      userId: cmd.userId,
      body,
      bodyOriginal,
      canvasColor,
      textColor,
      askLemma: storedAskLemma,
      images: images.map((i) => ({
        url: i.url.trim(),
        providerFileId: i.providerFileId.trim(),
        // Auto-tayang: staging URL langsung jadi public (post-moderation).
        publicUrl: i.url.trim(),
        contentWarnings: [],
      })),
    });

    // Viewers circle persist sampai Jinye baru: reset row views Jinye lama.
    await this.repo.purgeViewsForAuthorExcept(cmd.userId, created.id);

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'jinye',
      entityId: created.id,
      newData: {
        status: created.status,
        has_images: created.images.length > 0,
        has_pending_audio: !!cmd.hasPendingAudio,
        body_len: created.body.length,
      },
      requestId: cmd.requestId ?? null,
    });

    await this.activityEvents?.safe({
      kind: 'jinye_created',
      actorId: cmd.userId,
      targetId: created.id,
      dedupeKey: `jinye:${created.id}`,
      payload: jinyeFeedPayload({
        body: created.body,
        imageCount: created.images.length,
        hasAudio: !!cmd.hasPendingAudio,
        askLemma: created.askLemma,
      }),
    });

    if (created.body && !rawAskLemma) {
      await this.notifyMentionedUsers({
        jinyeId: created.id,
        actorId: cmd.userId,
        body: created.body,
      });
    }

    // Create tanpa `#`: skip index (hindari SELECT/DELETE kosong di hot path).
    const hashtagText = jinyeHashtagText(created);
    if (hashtagText?.includes('#')) {
      await indexJinyeHashtags(this.hashtags, created, created.createdAt);
    }

    return created;
  }

  /**
   * Mention (@username) di body Jinye OP: tipe `jinye_mention`.
   * Push tanpa cooldown. Either-way block = skip notify (#513).
   */
  private async notifyMentionedUsers(input: {
    jinyeId: string;
    actorId: string;
    body: string;
  }): Promise<void> {
    if (!this.inbox && !this.notifyUser) return;
    if (!this.userRepo) return;

    try {
      const usernames = extractMentions(input.body);
      if (usernames.length === 0) return;

      const mentioned = await findMentionableUsers(
        (names) => this.userRepo!.findMentionableByUsernames(names),
        usernames,
      );
      if (mentioned.length === 0) return;

      let actorName = 'Seseorang';
      const actor = await this.userRepo.findById(input.actorId);
      if (actor) actorName = actor.displayName?.trim() || actor.username;

      const snippet = truncateSnippet(input.body);
      const body = `${actorName} menyebutmu di Jinye: ${snippet}`;

      for (const user of mentioned) {
        if (user.id === input.actorId) continue;
        if (
          this.userBlocks &&
          (await this.userBlocks.isBlockedEitherWay(input.actorId, user.id))
        ) {
          continue;
        }

        if (this.inbox) {
          await this.inbox.execute({
            userId: user.id,
            type: 'jinye_mention',
            targetKind: 'jinye',
            targetId: input.jinyeId,
            actorId: input.actorId,
            title: JINYE_MENTION_TITLE,
            body,
            refreshOnConflict: false,
            actionKind: 'jinye',
            actionValue: input.jinyeId,
          });
        }
        if (this.notifyUser) {
          await this.notifyUser.execute({
            userId: user.id,
            title: JINYE_MENTION_TITLE,
            body,
            actorId: input.actorId,
            data: {
              type: 'jinye_mention',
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
          msg: 'jinye mention notify failed',
          jinye_id: input.jinyeId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}
