import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { RateLimitedError, ValidationError } from '@/shared/errors/app-error';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import {
  BEKESAH_CREATE_QUOTA,
  BEKESAH_CREATE_QUOTA_MS,
  BEKESAH_LABEL_MAX,
  type BekesahCard,
} from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { bekesahCreatedPayload } from '../utils/bekesah-payload';
import {
  assertBekesahHasContent,
  assertBekesahMarkdown,
} from '../utils/bekesah-markdown';

export interface CreateBekesahCommand {
  userId: string;
  bodyMarkdown?: string | null;
  lat?: number | null;
  lng?: number | null;
  locationLabel?: string | null;
  requestId?: string | null;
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

    // TODO(hashtag): index parseHashtags(stripMarkdown(body)) saat Slice hashtag.
    return created;
  }
}
