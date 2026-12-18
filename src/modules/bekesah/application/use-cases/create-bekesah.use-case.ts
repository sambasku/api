import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { RateLimitedError, ValidationError } from '@/shared/errors/app-error';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import {
  BEKESAH_CREATE_QUOTA,
  BEKESAH_CREATE_QUOTA_MS,
  BEKESAH_LABEL_MAX,
  BEKESAH_NOTIFY_FANOUT_CAP,
  type BekesahCard,
} from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { bekesahCreatedPayload } from '../utils/bekesah-payload';
import {
  assertBekesahHasContent,
  assertBekesahMarkdown,
} from '../utils/bekesah-markdown';
import {
  indexBekesahHashtags,
  type BekesahHashtagIndex,
} from '../utils/index-bekesah-hashtags';

export interface CreateBekesahCommand {
  userId: string;
  bodyMarkdown?: string | null;
  lat?: number | null;
  lng?: number | null;
  locationLabel?: string | null;
  requestId?: string | null;
}

/** Fan-out create. Block either-way di-batch sebelum inbox/push. */
export interface BekesahCreateNotify {
  follows: {
    listBekesahNotifyFollowerIds(followeeId: string, limit: number): Promise<string[]>;
  };
  blocks: {
    blockedEitherWayPeerIds(userId: string, peerIds: string[]): Promise<string[]>;
  };
  users: {
    findById(id: string): Promise<{ displayName: string; username: string } | null>;
  };
  inbox?: Pick<RecordInboxNotificationUseCase, 'execute'>;
  push?: Pick<NotifyUserUseCase, 'execute'>;
}

export class CreateBekesahUseCase {
  constructor(
    private readonly repo: BekesahRepository,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
    private readonly blocklistRepo: Pick<CommentBlocklistRepository, 'listAllActiveWords'>,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: {
      safe: (cmd: {
        kind: 'bekesah_created';
        actorId: string;
        targetId: string;
        dedupeKey: string;
        payload?: string | null;
      }) => Promise<void>;
    },
    private readonly notify?: BekesahCreateNotify,
    private readonly hashtags?: BekesahHashtagIndex,
  ) {}

  async execute(cmd: CreateBekesahCommand): Promise<BekesahCard> {
    await assertCanContribute(cmd.userId);

    const body = (cmd.bodyMarkdown ?? '').trim();
    const lat = cmd.lat ?? null;
    const lng = cmd.lng ?? null;
    const hasLat = lat != null;
    const hasLng = lng != null;
    if (hasLat !== hasLng) {
      throw new ValidationError([
        {
          field: hasLat ? 'lng' : 'lat',
          message: 'Latitude dan longitude harus diisi bersamaan.',
        },
      ]);
    }
    if (hasLat && (lat! < -90 || lat! > 90 || lng! < -180 || lng! > 180)) {
      throw new ValidationError([
        { field: 'lat', message: 'Koordinat lokasi tidak valid.' },
      ]);
    }

    let locationLabel = cmd.locationLabel?.trim() || null;
    if (locationLabel && locationLabel.length > BEKESAH_LABEL_MAX) {
      throw new ValidationError([
        {
          field: 'location_label',
          message: `Label lokasi maksimal ${BEKESAH_LABEL_MAX} karakter.`,
        },
      ]);
    }
    if (locationLabel && !hasLat) {
      throw new ValidationError([
        {
          field: 'location_label',
          message: 'Label lokasi butuh pin di peta.',
        },
      ]);
    }

    const checked = assertBekesahMarkdown(body);
    assertBekesahHasContent({
      plain: checked.plain,
      imageCount: checked.imageCount,
      hasLocation: hasLat,
    });

    if (checked.plain) {
      await assertUgcTextQualityWithStrike(checked.plain, {
        userId: cmd.userId,
        abuse: this.abuse,
        entityType: 'bekesah',
        requestId: cmd.requestId,
        field: 'body_markdown',
        minMeaningfulChars: 1,
      });
    }

    const since = new Date(Date.now() - BEKESAH_CREATE_QUOTA_MS);
    const used = await this.repo.countOriginalsSince(cmd.userId, since);
    if (used >= BEKESAH_CREATE_QUOTA) {
      const oldest = await this.repo.oldestOriginalSince(cmd.userId, since);
      const retryAfterSeconds = oldest
        ? Math.max(
            1,
            Math.ceil((oldest.getTime() + BEKESAH_CREATE_QUOTA_MS - Date.now()) / 1000),
          )
        : 60;
      throw new RateLimitedError(
        'Kamu sudah mengirim 10 Bekesah dalam sejam terakhir. Coba lagi nanti ya.',
        retryAfterSeconds,
      );
    }

    let stored = body;
    let bodyOriginal: string | null = null;
    if (stored || locationLabel) {
      const blocked = await this.blocklistRepo.listAllActiveWords();
      if (stored) {
        const filtered = applyBlocklistFilter(stored, blocked);
        if (filtered !== stored) bodyOriginal = stored;
        stored = filtered;
      }
      if (locationLabel) {
        locationLabel = applyBlocklistFilter(locationLabel, blocked);
      }
    }

    const created = await this.repo.create({
      userId: cmd.userId,
      bodyMarkdown: stored,
      bodyOriginal,
      lat,
      lng,
      locationLabel,
    });

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'bekesah',
      entityId: created.id,
      newData: {
        status: created.status,
        has_location: hasLat,
        image_count: checked.imageCount,
        body_len: stored.length,
      },
      requestId: cmd.requestId ?? null,
    });

    await this.activityEvents?.safe({
      kind: 'bekesah_created',
      actorId: cmd.userId,
      targetId: created.id,
      dedupeKey: `bekesah:${created.id}`,
      payload: bekesahCreatedPayload({
        plain: checked.plain,
        imageCount: checked.imageCount,
        locationLabel,
        hasLocation: hasLat,
      }),
    });

    await indexBekesahHashtags(
      this.hashtags,
      {
        id: created.id,
        userId: created.userId,
        bodyMarkdown: stored,
        repostOfId: created.repostOfId,
      },
      created.createdAt,
    );

    await this.notifyOptedInFollowers({
      authorId: cmd.userId,
      bekesahId: created.id,
      plain: checked.plain,
    });
    return created;
  }

  /**
   * Inbox + push hanya follower `notify_bekesah`. Blok either-way diskip.
   * Gagal kirim tidak membatalkan create. Komen dan repost tidak lewat sini.
   */
  private async notifyOptedInFollowers(input: {
    authorId: string;
    bekesahId: string;
    plain: string;
  }): Promise<void> {
    const notify = this.notify;
    if (!notify || (!notify.inbox && !notify.push)) return;

    try {
      const followerIds = await notify.follows.listBekesahNotifyFollowerIds(
        input.authorId,
        BEKESAH_NOTIFY_FANOUT_CAP,
      );
      const peers = followerIds.filter((id) => id && id !== input.authorId);
      if (peers.length === 0) return;

      const blocked = new Set(
        await notify.blocks.blockedEitherWayPeerIds(input.authorId, peers),
      );
      const actor = await notify.users.findById(input.authorId);
      const actorName = actor?.displayName?.trim() || actor?.username || 'Seseorang';
      const snippet = input.plain.replace(/\s+/g, ' ').trim().slice(0, 80);
      const title = 'Bekesah baru';
      const body = snippet
        ? `${actorName} menulis Bekesah: ${snippet}`
        : `${actorName} menulis Bekesah.`;

      for (const userId of peers) {
        if (blocked.has(userId)) continue;
        if (notify.inbox) {
          await notify.inbox.execute({
            userId,
            type: 'bekesah_created',
            targetKind: 'bekesah',
            targetId: input.bekesahId,
            actorId: input.authorId,
            title,
            body,
            actionKind: 'bekesah',
            actionValue: input.bekesahId,
          });
        }
        if (notify.push) {
          await notify.push.execute({
            userId,
            title,
            body,
            actorId: input.authorId,
            data: {
              type: 'bekesah_created',
              target_kind: 'bekesah',
              target_id: input.bekesahId,
              action_kind: 'bekesah',
              action_value: input.bekesahId,
            },
          });
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'bekesah create notify failed',
          bekesah_id: input.bekesahId,
          actor_id: input.authorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}
