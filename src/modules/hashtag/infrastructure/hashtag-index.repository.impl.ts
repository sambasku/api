import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import type { AppDatabase, AppTransaction } from '@/shared/database/drizzle/client';
import { hashtagQuotaEvents, hashtagUses, hashtags } from '@/shared/database/drizzle/schema';
import { generateId } from '@/shared/utils/ulid';
import type {
  ClearHashtagUsesInput,
  HashtagIndexRepository,
  ReplaceHashtagUsesInput,
} from '../domain/hashtag-index.repository';

type HashtagWriter = AppDatabase | AppTransaction;

export class HashtagIndexRepositoryImpl implements HashtagIndexRepository {
  constructor(private readonly db: AppDatabase) {}

  async replace(input: ReplaceHashtagUsesInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const idByTag = await this.upsertTags(
        tx,
        input.tags,
        input.createdAt,
        input.authorId,
      );
      await this.deleteUses(tx, input);
      if (input.tags.length === 0) return;

      await tx.insert(hashtagUses).values(
        input.tags.map((tag) => {
          const hashtagId = idByTag.get(tag);
          if (!hashtagId) {
            throw new Error(`hashtag upsert missed tag: ${tag}`);
          }
          return {
            id: generateId(),
            hashtagId,
            sourceKind: input.sourceKind,
            sourceId: input.sourceId,
            authorId: input.authorId,
            createdAt: input.createdAt,
          };
        }),
      );

      if (input.recordQuota) {
        await tx.insert(hashtagQuotaEvents).values({
          id: generateId(),
          authorId: input.authorId,
          // Wall-clock: jangan pakai createdAt konten (post lama bypass jam).
          createdAt: input.quotaAt ?? new Date(),
        });
      }
    });
  }

  async clear(input: ClearHashtagUsesInput): Promise<void> {
    await this.deleteUses(this.db, input);
  }

  async sourceHasUses(input: ClearHashtagUsesInput): Promise<boolean> {
    const rows = await this.db
      .select({ id: hashtagUses.id })
      .from(hashtagUses)
      .where(
        and(
          eq(hashtagUses.sourceKind, input.sourceKind),
          eq(hashtagUses.sourceId, input.sourceId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async countTaggedPostsSince(authorId: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(hashtagQuotaEvents)
      .where(
        and(
          eq(hashtagQuotaEvents.authorId, authorId),
          gte(hashtagQuotaEvents.createdAt, since),
        ),
      );
    return Number(rows[0]?.n ?? 0);
  }

  async findExistingTags(tags: string[]): Promise<string[]> {
    if (tags.length === 0) return [];
    const rows = await this.db
      .select({ tag: hashtags.tag })
      .from(hashtags)
      .where(inArray(hashtags.tag, tags));
    return rows.map((row) => row.tag);
  }

  async countIntroducedTagsSince(authorId: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(hashtags)
      .where(
        and(eq(hashtags.createdBy, authorId), gte(hashtags.createdAt, since)),
      );
    return Number(rows[0]?.n ?? 0);
  }

  /**
   * Resolve id per tag. Tag yang sudah ada = SELECT saja (tanpa
   * ON CONFLICT DO UPDATE no-op yang tetap menulis B-tree).
   * Tag baru = INSERT; race unik → DO UPDATE no-op + RETURNING.
   */
  private async upsertTags(
    tx: AppTransaction,
    tags: string[],
    createdAt: Date,
    createdBy: string,
  ): Promise<Map<string, string>> {
    const idByTag = new Map<string, string>();
    if (tags.length === 0) return idByTag;

    const existing = await tx
      .select({ id: hashtags.id, tag: hashtags.tag })
      .from(hashtags)
      .where(inArray(hashtags.tag, tags));
    for (const row of existing) idByTag.set(row.tag, row.id);

    const missing = tags.filter((tag) => !idByTag.has(tag));
    if (missing.length === 0) return idByTag;

    const inserted = await tx
      .insert(hashtags)
      .values(
        missing.map((tag) => ({
          id: generateId(),
          tag,
          createdAt,
          createdBy,
        })),
      )
      .onConflictDoUpdate({
        target: hashtags.tag,
        set: { tag: sql`excluded.tag` },
      })
      .returning({ id: hashtags.id, tag: hashtags.tag });

    for (const row of inserted) idByTag.set(row.tag, row.id);
    return idByTag;
  }

  private async deleteUses(
    writer: HashtagWriter,
    input: ClearHashtagUsesInput,
  ): Promise<void> {
    await writer
      .delete(hashtagUses)
      .where(
        and(
          eq(hashtagUses.sourceKind, input.sourceKind),
          eq(hashtagUses.sourceId, input.sourceId),
        ),
      );
  }
}
