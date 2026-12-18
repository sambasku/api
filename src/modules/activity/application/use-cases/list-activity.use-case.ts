import { eq } from 'drizzle-orm';
import { users } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { ValidationError } from '@/shared/errors/app-error';
import { wibHour } from '@/modules/app-engagement/domain/wib';
import type { ActivityItem } from '../../domain/entities/activity-item.entity';
import {
  ACTIVITY_DEFAULT_LIMIT,
  decodeActivityCursor,
  encodeActivityCursor,
  FEED_CATEGORY_KINDS,
  type ActivityCursor,
  type FeedCategory,
} from '../../domain/merge-activity';
import type { ActivityEventFeedRepositoryImpl } from '../../infrastructure/activity-event-feed.repository.impl';

export type ListActivityPage = {
  items: ActivityItem[];
  nextCursor: string | null;
  hasMore: boolean;
  /** True = auth + category=all, filter jam daftar aktif. */
  joinHourFiltered: boolean;
  /** Jam WIB (0-23) yang dipakai filter; null bila tidak difilter. */
  joinHourWib: number | null;
};

export type ListActivityInput = {
  limit?: number;
  cursor?: string;
  /** Buang baris milik user ini. `undefined` = feed publik utuh (tamu). */
  excludeUserId?: string;
  /** #193: kategori chips feed. `all` (default) = tanpa filter kind. */
  category?: FeedCategory;
  /** Viewer login: sembunyikan actor yang diblokir + (Semua) filter jam daftar. */
  viewerId?: string | null;
};

export class ListActivityUseCase {
  constructor(
    private readonly eventFeedRepo: Pick<ActivityEventFeedRepositoryImpl, 'listFeed'>,
    private readonly db?: AppDatabase,
  ) {}

  async execute(input: ListActivityInput): Promise<ListActivityPage> {
    const {
      limit = ACTIVITY_DEFAULT_LIMIT,
      cursor,
      excludeUserId,
      category = 'all',
      viewerId,
    } = input;

    let before: ActivityCursor | undefined;
    if (cursor) {
      try {
        before = decodeActivityCursor(cursor);
      } catch {
        throw new ValidationError([
          { field: 'cursor', message: 'Format cursor tidak valid' },
        ]);
      }
    }

    // #193: resolve kategori -> kinds di satu tempat ini; repo tetap generik
    // kinds[] seperti timeline profil. `all` = null = TANPA filter.
    // (null vs [] bukan gaya-gayaan: repo cek kinds.length > 0 sebelum
    // menambah kondisi SQL - [] = filter mati diam-diam.)
    const kinds = FEED_CATEGORY_KINDS[category];

    // Join-hour hanya Semua + Bearer sah. foryou/chip lain / tamu: null.
    let joinHourWib: number | null = null;
    if (viewerId && category === 'all' && this.db) {
      const [row] = await this.db
        .select({ createdAt: users.createdAt })
        .from(users)
        .where(eq(users.id, viewerId))
        .limit(1);
      if (row?.createdAt) {
        joinHourWib = wibHour(row.createdAt);
      }
    }

    // Sumber: activity_events (write-through log) - satu query menggantikan
    // agregasi 11 sumber (#86). Logika merge/censor/blocklist feed lama tidak
    // diperlukan lagi: visibility dicek read-time di repo event.
    const items = await this.eventFeedRepo.listFeed(
      limit + 1,
      before,
      excludeUserId,
      kinds,
      viewerId,
      joinHourWib,
    );

    const hasMore = items.length > limit;
    const page = hasMore ? items.slice(0, limit) : items;
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeActivityCursor({ createdAt: last.createdAt, id: last.id })
        : null;

    return {
      items: page,
      nextCursor,
      hasMore,
      joinHourFiltered: joinHourWib != null,
      joinHourWib,
    };
  }
}
