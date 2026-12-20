import type {
  BekesahCard,
  BekesahCursor,
  BekesahRecord,
} from '../entities/bekesah.entity';

export interface CreateBekesahInput {
  userId: string;
  bodyMarkdown: string;
  bodyOriginal: string | null;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
}

export interface BekesahRepository {
  create(input: CreateBekesahInput): Promise<BekesahCard>;
  findById(id: string): Promise<BekesahRecord | null>;
  /** Published + author aktif. Sembunyi bila blok either-way. */
  findVisibleById(id: string, viewerId: string | null): Promise<BekesahCard | null>;
  listFollowing(
    viewerId: string,
    limit: number,
    cursor?: BekesahCursor,
  ): Promise<{ items: BekesahCard[]; hasMore: boolean }>;
  listPublishedByUser(
    userId: string,
    viewerId: string | null,
    limit: number,
    cursor?: BekesahCursor,
  ): Promise<{ items: BekesahCard[]; hasMore: boolean }>;
  countOriginalsSince(userId: string, since: Date): Promise<number>;
  oldestOriginalSince(userId: string, since: Date): Promise<Date | null>;
  markDeletedByAuthor(id: string, userId: string): Promise<boolean>;
  /** Repost polos. Tidak makan kuota create. */
  createRepost(input: { userId: string; repostOfId: string }): Promise<BekesahCard>;
  findPlainRepostByUser(originalId: string, userId: string): Promise<BekesahRecord | null>;
  adjustCount(
    id: string,
    field: 'comment' | 'repost' | 'reaction',
    delta: number,
  ): Promise<void>;
}
