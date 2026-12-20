import { and, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  BEKESAH_REACTION_KINDS,
  bekesahReactions,
  type BekesahReactionKind,
  type BekesahReactionTarget,
} from '@/shared/database/drizzle/schema/bekesah-reactions.schema';
import type {
  BekesahReactionRepository,
  BekesahReactionSummary,
} from '../domain/repositories/bekesah-reaction.repository';

export class BekesahReactionRepositoryImpl implements BekesahReactionRepository {
  constructor(private readonly db: AppDatabase) {}

  async getSummary(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    viewerUserId?: string | null;
  }): Promise<BekesahReactionSummary> {
    const rows = await this.db
      .select({
        kind: bekesahReactions.kind,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(bekesahReactions)
      .where(
        and(
          eq(bekesahReactions.targetType, input.targetType),
          eq(bekesahReactions.targetId, input.targetId),
        ),
      )
      .groupBy(bekesahReactions.kind);

    const countsByKind: Partial<Record<BekesahReactionKind, number>> = {};
    let total = 0;
    for (const row of rows) {
      const kind = row.kind as BekesahReactionKind;
      if (!BEKESAH_REACTION_KINDS.includes(kind)) continue;
      countsByKind[kind] = row.count;
      total += row.count;
    }

    let myKind: BekesahReactionKind | null = null;
    if (input.viewerUserId) {
      const mine = await this.db
        .select({ kind: bekesahReactions.kind })
        .from(bekesahReactions)
        .where(
          and(
            eq(bekesahReactions.targetType, input.targetType),
            eq(bekesahReactions.targetId, input.targetId),
            eq(bekesahReactions.userId, input.viewerUserId),
          ),
        )
        .limit(1);
      if (mine[0]?.kind) myKind = mine[0].kind as BekesahReactionKind;
    }

    return { countsByKind, total, myKind };
  }

  async upsert(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    userId: string;
    kind: BekesahReactionKind;
  }): Promise<{ inserted: boolean; previousKind: BekesahReactionKind | null }> {
    const now = new Date();
    const rows = await this.db
      .insert(bekesahReactions)
      .values({
        targetType: input.targetType,
        targetId: input.targetId,
        userId: input.userId,
        kind: input.kind,
        createdAt: now,
        updatedAt: null,
      })
      .onConflictDoUpdate({
        target: [
          bekesahReactions.userId,
          bekesahReactions.targetType,
          bekesahReactions.targetId,
        ],
        set: { kind: input.kind, updatedAt: now },
        setWhere: sql`${bekesahReactions.kind} != ${input.kind}`,
      })
      .returning({
        kind: bekesahReactions.kind,
        updatedAt: bekesahReactions.updatedAt,
      });

    if (rows.length === 0) {
      return { inserted: false, previousKind: input.kind };
    }
    if (rows[0].updatedAt == null) {
      return { inserted: true, previousKind: null };
    }
    const other = BEKESAH_REACTION_KINDS.find((k) => k !== input.kind) ?? input.kind;
    return { inserted: false, previousKind: other };
  }

  async delete(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    userId: string;
  }): Promise<boolean> {
    const deleted = await this.db
      .delete(bekesahReactions)
      .where(
        and(
          eq(bekesahReactions.targetType, input.targetType),
          eq(bekesahReactions.targetId, input.targetId),
          eq(bekesahReactions.userId, input.userId),
        ),
      )
      .returning({ id: bekesahReactions.id });
    return deleted.length > 0;
  }
}
