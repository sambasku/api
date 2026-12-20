import type { Context } from 'hono';
import type { AuthUser } from '@/shared/types';
import type { ActivityItem } from '../../domain/entities/activity-item.entity';
import type { ListActivityUseCase } from '../../application/use-cases/list-activity.use-case';
import type { ListForYouUseCase } from '@/modules/feed-trending/application/list-for-you.use-case';
import type { RecordCardShareUseCase } from '../../application/use-cases/record-card-share.use-case';
import type { ShareWordCardToFeedUseCase } from '@/modules/share/application/use-cases/share-word-card-to-feed.use-case';
import { BadRequestError } from '@/shared/errors/app-error';
import { WORD_CARD_SHARE_MAX_BYTES } from '@/modules/share/domain/word-card-share-image';
import type { UpdateActivityEventVisibilityUseCase } from '../../application/use-cases/update-activity-event-visibility.use-case';
import type {
  ListActivityQuery,
  UpdateActivityVisibilityBody,
} from './validators/activity.validator';

function toWire(item: ActivityItem) {
  return {
    id: item.id,
    kind: item.kind,
    created_at: item.createdAt.toISOString(),
    actor: item.actor
      ? {
          username: item.actor.username,
          display_name: item.actor.displayName,
          avatar_url: item.actor.avatarUrl,
          is_verifier: item.actor.isVerifier,
          is_sponsor: item.actor.isSponsor,
          sponsor_tier: item.actor.sponsorTier,
          displayed_role_badge: item.actor.displayedRoleBadge,
        }
      : null,
    body: item.body,
    subtitle: item.subtitle,
    target: item.target,
    reason: item.reason ?? null,
    preview_image_url: item.previewImageUrl ?? null,
    preview_image_count: item.previewImageCount ?? null,
    preview_audio_url: item.previewAudioUrl ?? null,
    preview_audio_duration_ms: item.previewAudioDurationMs ?? null,
    announcement: item.announcement
      ? (() => {
          const a = item.announcement!;
          return {
            id: a.id,
            title: a.title,
            body: a.body,
            // #64: body_type wajib di wire - tanpa ini parser mobile
            // jatuh plain diam-diam, md/webview tak render di jalur feed.
            body_type: a.bodyType,
            action_url: a.actionUrl,
            action_label: a.actionLabel,
            expired: a.expired,
          };
        })()
      : null,
  };
}

export class ActivityController {
  constructor(
    private readonly deps: {
      list: ListActivityUseCase;
      /** Chip Rekomendasi; absen = `category=foryou` jatuh ke perilaku Semua. */
      forYou?: ListForYouUseCase;
      recordCardShare: RecordCardShareUseCase;
      shareWordCardToFeed?: ShareWordCardToFeedUseCase;
      updateVisibility?: UpdateActivityEventVisibilityUseCase;
    },
  ) {}

  async list(c: Context, query: ListActivityQuery) {
    // #167: Bearer sah → karya sendiri selalu dibuang (server-side, klien
    // render as-is). Tanpa token (tamu, token basi yang ditelan soft-auth)
    // feed tetap publik penuh. Query `exclude_self` jadi no-op (deprecated):
    // tetap diterima validator agar klien lama tidak 400.
    const viewerId = c.get('user')?.user_id;
    const excludeUserId = viewerId;

    const page =
      query.category === 'foryou' && this.deps.forYou
        ? await this.deps.forYou.execute({
            limit: query.limit,
            cursor: query.cursor,
            excludeUserId,
            viewerId: viewerId ?? null,
          })
        : await this.deps.list.execute({
            limit: query.limit,
            cursor: query.cursor,
            excludeUserId,
            // #193: filter kategori chips feed (default 'all' = tanpa filter).
            category: query.category,
            viewerId: viewerId ?? null,
          });

    // Response berbeda per identitas (Bearer sah = exclude self), jadi cache
    // per URL saja tidak boleh dipakai. Belum ada cache di API untuk route
    // ini; ini pagar buat nanti kalau ada CDN di depan.
    c.header('Vary', 'Authorization');
    const joinHourFiltered =
      'joinHourFiltered' in page ? Boolean(page.joinHourFiltered) : false;
    const joinHourWib =
      'joinHourWib' in page && typeof page.joinHourWib === 'number'
        ? page.joinHourWib
        : null;
    return c.json({
      success: true as const,
      data: page.items.map(toWire),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
        // #497: true = Bearer sah, karya sendiri sudah disaring. false = tamu
        // atau token basi ditelan soft-auth (feed penuh). Klien login yang
        // minta exclude tapi dapat false wajib refresh token + ulang, jangan cache.
        self_excluded: Boolean(viewerId),
        // Join-hour: hanya category=all + auth. foryou/trending tidak set.
        join_hour_filtered: joinHourFiltered,
        ...(joinHourFiltered && joinHourWib != null
          ? { join_hour_wib: joinHourWib }
          : {}),
      },
    });
  }

  async recordCardShare(c: Context, wordId: string) {
    const user = c.get('user') as AuthUser;
    const { recorded } = await this.deps.recordCardShare.execute(user.user_id, wordId);
    return c.json({ success: true as const, data: { recorded } }, recorded ? 201 : 200);
  }

  async shareWordCardToFeed(c: Context, wordId: string) {
    if (!this.deps.shareWordCardToFeed) {
      throw new Error('shareWordCardToFeed use case belum dikonfigurasi');
    }
    const user = c.get('user') as AuthUser;
    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > WORD_CARD_SHARE_MAX_BYTES + 1024 * 1024) {
      throw new BadRequestError('IMAGE_TOO_LARGE', 'File gambar terlalu besar (maks 5 MB)', [
        { field: 'file', message: 'Ukuran maksimal 5 MB' },
      ]);
    }
    const body = await c.req.parseBody({ all: true });
    const part = body['file'];
    if (!part || typeof part === 'string') {
      throw new BadRequestError('VALIDATION_ERROR', 'Gambar kartu wajib diunggah', [
        { field: 'file', message: 'Field multipart `file` wajib berisi gambar' },
      ]);
    }
    const file = part as File;
    const captionRaw = typeof body['caption'] === 'string' ? body['caption'] : null;
    const data = await this.deps.shareWordCardToFeed.execute({
      userId: user.user_id,
      wordId,
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: file.type || null,
      filename: file.name || null,
      caption: captionRaw,
    });
    return c.json(
      {
        success: true as const,
        data: { image_url: data.imageUrl, recorded: data.recorded },
      },
      data.recorded ? 201 : 200,
    );
  }

  async updateVisibility(
    c: Context,
    eventId: string,
    body: UpdateActivityVisibilityBody,
  ) {
    const user = c.get('user') as AuthUser;
    if (!this.deps.updateVisibility) {
      throw new Error('updateVisibility use case belum dikonfigurasi');
    }
    const updated = await this.deps.updateVisibility.execute(
      eventId,
      user.user_id,
      body.visibility,
    );
    return c.json({ success: true as const, data: updated }, 200);
  }
}
