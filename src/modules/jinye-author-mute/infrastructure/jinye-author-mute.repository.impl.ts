import { and, desc, eq, lt } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { jinyeAuthorMutes, users } from '@/shared/database/drizzle/schema';
import type { JinyeAuthorMute } from '../domain/entities/jinye-author-mute.entity';
import type { JinyeAuthorMuteRepository } from '../domain/repositories/jinye-author-mute.repository';

export class JinyeAuthorMuteRepositoryImpl implements JinyeAuthorMuteRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(muterId: string, mutedId: string): Promise<JinyeAuthorMute> {
    const createdAt = new Date();
    await this.db
      .insert(jinyeAuthorMutes)
      .values({ muterId, mutedId, createdAt })
      .onConflictDoNothing();
    const [row] = await this.db
      .select()
      .from(jinyeAuthorMutes)
      .where(
        and(
          eq(jinyeAuthorMutes.muterId, muterId),
          eq(jinyeAuthorMutes.mutedId, mutedId),
        ),
      )
      .limit(1);
    if (!row) throw new Error('jinye author mute insert failed');
    return {
      muterId: row.muterId,
      mutedId: row.mutedId,
      createdAt: row.createdAt,
    };
  }

  async delete(muterId: string, mutedId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(jinyeAuthorMutes)
      .where(
        and(
          eq(jinyeAuthorMutes.muterId, muterId),
          eq(jinyeAuthorMutes.mutedId, mutedId),
        ),
      )
      .returning({ muterId: jinyeAuthorMutes.muterId });
    return deleted.length > 0;
  }

  async isMuted(muterId: string, mutedId: string): Promise<boolean> {
    if (!muterId || !mutedId || muterId === mutedId) return false;
    const [row] = await this.db
      .select({ muterId: jinyeAuthorMutes.muterId })
      .from(jinyeAuthorMutes)
      .where(
        and(
          eq(jinyeAuthorMutes.muterId, muterId),
          eq(jinyeAuthorMutes.mutedId, mutedId),
        ),
      )
      .limit(1);
    return !!row;
  }

  async listByMuter(
    muterId: string,
    limit: number,
    cursor?: string,
  ): Promise<{
    items: JinyeAuthorMute[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const rows = await this.db
      .select({
        muterId: jinyeAuthorMutes.muterId,
        mutedId: jinyeAuthorMutes.mutedId,
        createdAt: jinyeAuthorMutes.createdAt,
        mutedUsername: users.username,
        mutedDisplayName: users.displayName,
        mutedAvatarUrl: users.avatarUrl,
      })
      .from(jinyeAuthorMutes)
      .innerJoin(users, eq(users.id, jinyeAuthorMutes.mutedId))
      .where(
        and(
          eq(jinyeAuthorMutes.muterId, muterId),
          cursor ? lt(jinyeAuthorMutes.mutedId, cursor) : undefined,
        ),
      )
      .orderBy(desc(jinyeAuthorMutes.mutedId))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items: JinyeAuthorMute[] = page.map((r) => ({
      muterId: r.muterId,
      mutedId: r.mutedId,
      createdAt: r.createdAt,
      mutedUsername: r.mutedUsername,
      mutedDisplayName: r.mutedDisplayName?.trim() || r.mutedUsername,
      mutedAvatarUrl: r.mutedAvatarUrl,
    }));
    return {
      items,
      nextCursor: hasMore && items.length ? items[items.length - 1].mutedId : null,
      hasMore,
    };
  }
}
