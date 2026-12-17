import { and, desc, eq, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  authorNotBlockedByViewer,
  authorNotMutedByViewer,
} from '@/shared/database/drizzle/user-block-filter';
import { hashtagUses } from '@/shared/database/drizzle/schema/hashtag-uses.schema';
import { hashtags } from '@/shared/database/drizzle/schema/hashtags.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import type { HashtagSourceKind } from '../domain/hashtag-index.repository';
import type {
  HashtagTimelineItem,
  HashtagTimelineRepository,
  ListHashtagTimelineInput,
} from '../domain/hashtag-timeline.repository';

const SOURCE_KINDS = new Set<string>([
  'jinye',
  'chat',
  'comment',
  'pantun',
  'pantun_reply',
  'discussion',
  'discussion_reply',
]);

function asSourceKind(raw: string): HashtagSourceKind | null {
  return SOURCE_KINDS.has(raw) ? (raw as HashtagSourceKind) : null;
}

export class HashtagTimelineRepositoryImpl implements HashtagTimelineRepository {
  constructor(private readonly db: AppDatabase) {}

  async listTimeline(input: ListHashtagTimelineInput): Promise<HashtagTimelineItem[]> {
    const conditions: SQL[] = [
      eq(hashtags.tag, input.tag),
      isNull(hashtags.blockedAt),
    ];

    const notBlocked = authorNotBlockedByViewer(input.viewerId, hashtagUses.authorId);
    if (notBlocked) conditions.push(notBlocked);

    // Mute Jinye hanya untuk kind jinye (sama pola activity feed).
    if (input.viewerId) {
      const notMuted = authorNotMutedByViewer(input.viewerId, hashtagUses.authorId);
      if (notMuted) {
        conditions.push(
          sql`(${hashtagUses.sourceKind} != 'jinye' or (${notMuted}))`,
        );
      }
    }

    if (input.cursor) {
      const t = input.cursor.createdAt;
      const id = input.cursor.useId;
      conditions.push(
        or(
          lt(hashtagUses.createdAt, t),
          and(eq(hashtagUses.createdAt, t), lt(hashtagUses.id, id)),
        )!,
      );
    }

    const rows = await this.db
      .select({
        useId: hashtagUses.id,
        sourceKind: hashtagUses.sourceKind,
        sourceId: hashtagUses.sourceId,
        createdAt: hashtagUses.createdAt,
        authorId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(hashtagUses)
      .innerJoin(hashtags, eq(hashtagUses.hashtagId, hashtags.id))
      .innerJoin(users, eq(hashtagUses.authorId, users.id))
      .where(and(...conditions))
      .orderBy(desc(hashtagUses.createdAt), desc(hashtagUses.id))
      .limit(input.limit);

    const out: HashtagTimelineItem[] = [];
    for (const row of rows) {
      const kind = asSourceKind(row.sourceKind);
      if (!kind) continue;
      out.push({
        useId: row.useId,
        kind,
        id: row.sourceId,
        createdAt: row.createdAt,
        author: {
          id: row.authorId,
          username: row.username,
          displayName: row.displayName || row.username,
          avatarUrl: row.avatarUrl ?? null,
        },
      });
    }
    return out;
  }
}
