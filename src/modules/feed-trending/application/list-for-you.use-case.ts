import { ValidationError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import type { ActivityItem } from '@/modules/activity/domain/entities/activity-item.entity';
import type { ActivityEventKind } from '@/modules/activity/domain/entities/activity-event.entity';
import type { ActivityEventFeedRepositoryImpl } from '@/modules/activity/infrastructure/activity-event-feed.repository.impl';
import { interleave, jitteredScore } from '../domain/feed-trending-interleave';
import type {
  FeedTrendingFeedRepository,
  TrendingFeedRow,
} from '../domain/feed-trending-feed.repository';
import { coerceSqliteTimestamp } from '@/shared/database/drizzle/sqlite-timestamp';

/** Batas total satu sesi scroll Rekomendasi (H16): habis = selesai, bukan infinite. */
export const FYP_MAX_ITEMS = 100;
export const FYP_DEFAULT_LIMIT = 20;
/** Kind "baru ditambahkan" yang ikut dicampur (kata, wisata, kuliner, karya). */
export const FYP_NEW_KINDS: ActivityEventKind[] = [
  'word_created',
  'place_published',
  'cuisine_published',
  'karya_published',
  'usaha_published',
  'article_published',
  'event_published',
  'layanan_published',
  'tutur_adat_published',
];
const NEW_FETCH = 30;
/** Bobot bucket "Baru" relatif ke tiap bucket trending (1). */
const NEW_WEIGHT = 0.6;
/** Slot minimum "Baru": tiap 4 item ada >= 1 (campuran 8+ tipe trending tidak menenggelamkannya). */
const NEW_MIN_EVERY = 4;

/** Snapshot lebih tua dari ini dianggap basi (Dagu tiap 15 menit; lewat 2 jam = macet). */
export const FYP_MAX_SNAPSHOT_AGE_MS = 2 * 60 * 60 * 1000;

const CURSOR_RE = /^fyp:(\d+):(\d+)$/;

export type ListForYouInput = {
  limit?: number;
  cursor?: string;
  excludeUserId?: string;
  viewerId?: string | null;
  /** Untuk test; default `new Date()`. */
  now?: Date;
};

export type ListForYouPage = {
  items: ActivityItem[];
  nextCursor: string | null;
  hasMore: boolean;
};

const REASON_BODY = {
  viewed: ['trending_viewed', 'Sedang ramai dilihat'],
  commented: ['trending_commented', 'Sedang ramai dikomentari'],
  searched: ['trending_searched', 'Sedang ramai dicari'],
  going: ['trending_going', 'Banyak yang berencana hadir'],
  reacted: ['trending_reacted', 'Banyak yang bereaksi'],
} as const;

function toItem(row: TrendingFeedRow): ActivityItem {
  const [reason, label] = REASON_BODY[row.reason];
  const base = {
    id: `fyp_${row.entityType}:${row.entityId}`,
    createdAt: coerceSqliteTimestamp(row.createdAt) ?? new Date(0),
    actor: null,
    reason,
    previewImageUrl: row.previewImageUrl,
  };
  if (row.entityType === 'word') {
    return {
      ...base,
      kind: 'word',
      body: `"${row.title}"`,
      subtitle: null,
      target: { type: 'word', id: row.entityId },
    };
  }
  // Non-kata: body = label alasan, nama entitas di subtitle (mobile menampilkan nama).
  const named = {
    place: ['place_listing', 'place'],
    cuisine: ['culinary', 'culinary'],
    karya: ['karya', 'karya'],
    usaha: ['usaha', 'usaha'],
    article: ['article', 'article'],
    event: ['event', 'event'],
    pantun: ['pantun', 'pantun'],
    tutur_adat: ['tutur_adat', 'tutur_adat'],
    bekesah: ['bekesah', 'bekesah'],
  } as const;
  const [kind, targetType] = named[row.entityType];
  return {
    ...base,
    kind,
    body: label,
    subtitle: row.title,
    target: { type: targetType, id: row.slug ?? row.entityId },
  };
}

const targetKey = (i: ActivityItem) => (i.target ? `${i.target.type}:${i.target.id}` : i.id);

/**
 * Chip Rekomendasi (82-api-feed-trending): trending snapshot + "Baru"
 * dari activity_events, dicampur deterministik per generation.
 * Budget query: 1 (trending UNION ALL per tipe) + listFeed.
 */
export class ListForYouUseCase {
  constructor(
    private readonly trendingRepo: FeedTrendingFeedRepository,
    private readonly eventFeedRepo: Pick<ActivityEventFeedRepositoryImpl, 'listFeed'>,
  ) {}

  async execute(input: ListForYouInput): Promise<ListForYouPage> {
    const { limit = FYP_DEFAULT_LIMIT, cursor, excludeUserId, viewerId, now = new Date() } = input;

    let cursorGen: number | undefined;
    let pos = 0;
    if (cursor) {
      const m = CURSOR_RE.exec(cursor);
      if (!m) {
        throw new ValidationError([{ field: 'cursor', message: 'Format cursor tidak valid' }]);
      }
      cursorGen = Number(m[1]);
      pos = Number(m[2]);
    }

    const [allTrendRows, fresh] = await Promise.all([
      this.trendingRepo.listVisible({ generation: cursorGen, excludeUserId, now }),
      this.eventFeedRepo.listFeed(NEW_FETCH, undefined, excludeUserId, FYP_NEW_KINDS, viewerId),
    ]);
    // Snapshot basi (Dagu mati) tidak disajikan sebagai "ramai": jatuh ke "Baru".
    const snapshotAt = allTrendRows[0]?.computedAt;
    const stale =
      snapshotAt !== undefined && now.getTime() - snapshotAt.getTime() > FYP_MAX_SNAPSHOT_AGE_MS;
    if (stale) {
      logger.warn(
        { generation: allTrendRows[0]!.generation, computedAt: snapshotAt!.toISOString() },
        'snapshot feed trending basi, bagian trending dilewati',
      );
    }
    const trendRows = stale ? [] : allTrendRows;
    const generation = allTrendRows[0]?.generation ?? cursorGen ?? 0;

    const sorted = trendRows
      .map((r) => ({
        r,
        s: jitteredScore(r.score, `${generation}:${r.entityType}:${r.entityId}`),
      }))
      .sort((a, b) => b.s - a.s)
      .map(({ r }) => r);
    const trendingItems = sorted.map(toItem);

    // Entitas yang sudah trending menang atas baris "Baru" (H6).
    const seen = new Set(trendingItems.map(targetKey));
    const newItems = fresh
      .filter((i) => !seen.has(targetKey(i)))
      .map((i) => ({ ...i, reason: 'new' }));

    // Satu bucket per tipe entitas supaya tipe tak saling menenggelamkan.
    const byType = new Map<string, ActivityItem[]>();
    sorted.forEach((r, i) => {
      byType.set(r.entityType, [...(byType.get(r.entityType) ?? []), trendingItems[i]!]);
    });
    const ordered = interleave<ActivityItem>([
      ...[...byType].map(([type, items]) => ({ key: `trending:${type}`, items })),
      { key: 'new', weight: NEW_WEIGHT, items: newItems },
    ], { key: 'new', every: NEW_MIN_EVERY }).slice(0, FYP_MAX_ITEMS);

    const items = ordered.slice(pos, pos + limit);
    const hasMore = pos + limit < ordered.length;
    return {
      items,
      hasMore,
      nextCursor: hasMore ? `fyp:${generation}:${pos + limit}` : null,
    };
  }
}
