import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  PANTUN_REACTION_KINDS,
  pantunReactions,
  type PantunReactionKind,
  type PantunReactionTargetType,
} from '@/shared/database/drizzle/schema/pantun-reactions.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  PantunReactionRepository,
  PantunReactionSummary,
  PantunReactionTarget,
  PantunReactor,
} from '../domain/repositories/pantun-reaction.repository';
import { pantunReactionTargetKey } from '../domain/repositories/pantun-reaction.repository';

function emptySummary(): PantunReactionSummary {
  return { countsByKind: {}, total: 0, myKind: null };
}

function encodeReactionCursor(at: Date, id: string): string {
  return Buffer.from(`${at.getTime()}:${id}`, 'utf8').toString('base64url');
}

function decodeReactionCursor(
  cursor: string | undefined,
): { at: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const sep = raw.lastIndexOf(':');
    if (sep <= 0) return null;
    const ms = Number(raw.slice(0, sep));
    const id = raw.slice(sep + 1);
    if (!Number.isFinite(ms) || id.length === 0) return null;
    return { at: new Date(ms), id };
  } catch {
    return null;
  }
}

export class PantunReactionRepositoryImpl implements PantunReactionRepository {
  constructor(private readonly db: AppDatabase) {}

  async getSummary(input: {
    target: PantunReactionTarget;
    viewerUserId?: string | null;
  }): Promise<PantunReactionSummary> {
    const map = await this.getSummariesMany({
      targets: [input.target],
      viewerUserId: input.viewerUserId,
    });
    return map.get(pantunReactionTargetKey(input.target)) ?? emptySummary();
  }

  async getSummariesMany(input: {
    targets: PantunReactionTarget[];
    viewerUserId?: string | null;
  }): Promise<Map<string, PantunReactionSummary>> {
    const out = new Map<string, PantunReactionSummary>();
    if (input.targets.length === 0) return out;

    const deduped = [
      ...new Map(
        input.targets.map((t) => [pantunReactionTargetKey(t), t]),
      ).values(),
    ];
    for (const t of deduped) {
      out.set(pantunReactionTargetKey(t), emptySummary());
    }

    const ids = deduped.map((t) => t.targetId);
    const rows = await this.db
      .select({
        targetType: pantunReactions.targetType,
        targetId: pantunReactions.targetId,
        kind: pantunReactions.kind,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(pantunReactions)
      .where(inArray(pantunReactions.targetId, ids))
      .groupBy(
        pantunReactions.targetType,
        pantunReactions.targetId,
        pantunReactions.kind,
      );

    const wanted = new Set(deduped.map(pantunReactionTargetKey));
    for (const row of rows) {
      const key = `${row.targetType}:${row.targetId}`;
      if (!wanted.has(key)) continue;
      const kind = row.kind as PantunReactionKind;
      if (!PANTUN_REACTION_KINDS.includes(kind)) continue;
      const summary = out.get(key) ?? emptySummary();
      summary.countsByKind[kind] = row.count;
      summary.total += row.count;
      out.set(key, summary);
    }

    if (input.viewerUserId) {
      const mine = await this.db
        .select({
          targetType: pantunReactions.targetType,
          targetId: pantunReactions.targetId,
          kind: pantunReactions.kind,
        })
        .from(pantunReactions)
        .where(
          and(
            eq(pantunReactions.userId, input.viewerUserId),
            inArray(pantunReactions.targetId, ids),
          ),
        );
      for (const row of mine) {
        const key = `${row.targetType}:${row.targetId}`;
        if (!wanted.has(key)) continue;
        const summary = out.get(key) ?? emptySummary();
        summary.myKind = row.kind as PantunReactionKind;
        out.set(key, summary);
      }
    }

    return out;
  }

  async upsert(input: {
    target: PantunReactionTarget;
    userId: string;
    kind: PantunReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: PantunReactionKind | null;
  }> {
    const existing = await this.db
      .select({ kind: pantunReactions.kind })
      .from(pantunReactions)
      .where(
        and(
          eq(pantunReactions.targetType, input.target.targetType),
          eq(pantunReactions.targetId, input.target.targetId),
          eq(pantunReactions.userId, input.userId),
        ),
      )
      .limit(1);

    const previousKind =
      (existing[0]?.kind as PantunReactionKind | undefined) ?? null;

    if (previousKind === input.kind) {
      return { inserted: false, previousKind };
    }

    const now = new Date();
    if (previousKind == null) {
      await this.db.insert(pantunReactions).values({
        targetType: input.target.targetType,
        targetId: input.target.targetId,
        userId: input.userId,
        kind: input.kind,
        createdAt: now,
        updatedAt: null,
      });
      return { inserted: true, previousKind: null };
    }

    await this.db
      .update(pantunReactions)
      .set({ kind: input.kind, updatedAt: now })
      .where(
        and(
          eq(pantunReactions.targetType, input.target.targetType),
          eq(pantunReactions.targetId, input.target.targetId),
          eq(pantunReactions.userId, input.userId),
        ),
      );
    return { inserted: false, previousKind };
  }

  async delete(input: {
    target: PantunReactionTarget;
    userId: string;
  }): Promise<boolean> {
    const deleted = await this.db
      .delete(pantunReactions)
      .where(
        and(
          eq(pantunReactions.targetType, input.target.targetType),
          eq(pantunReactions.targetId, input.target.targetId),
          eq(pantunReactions.userId, input.userId),
        ),
      )
      .returning({ id: pantunReactions.id });
    return deleted.length > 0;
  }

  async listReactors(input: {
    target: PantunReactionTarget;
    kind?: PantunReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<PantunReactor>> {
    const limit = Math.min(Math.max(input.limit || 20, 1), 50);
    const cur = decodeReactionCursor(input.cursor);
    const conds = [
      eq(pantunReactions.targetType, input.target.targetType),
      eq(pantunReactions.targetId, input.target.targetId),
    ];
    if (input.kind) {
      conds.push(eq(pantunReactions.kind, input.kind));
    }
    if (cur) {
      conds.push(
        sql`(${pantunReactions.updatedAt} is not null and ${pantunReactions.updatedAt} < ${cur.at}) or (${pantunReactions.updatedAt} is null and ${pantunReactions.createdAt} < ${cur.at}) or (coalesce(${pantunReactions.updatedAt}, ${pantunReactions.createdAt}) = ${cur.at} and ${pantunReactions.id} < ${cur.id})`,
      );
    }
    const hideFilter = authorNotBlockedByViewer(
      input.viewerUserId,
      pantunReactions.userId,
    );
    if (hideFilter) conds.push(hideFilter);

    const rows = await this.db
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        kind: pantunReactions.kind,
        createdAt: pantunReactions.createdAt,
        updatedAt: pantunReactions.updatedAt,
        id: pantunReactions.id,
      })
      .from(pantunReactions)
      .innerJoin(users, eq(users.id, pantunReactions.userId))
      .where(and(...conds))
      .orderBy(
        desc(
          sql`coalesce(${pantunReactions.updatedAt}, ${pantunReactions.createdAt})`,
        ),
        desc(pantunReactions.id),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items: PantunReactor[] = pageRows.map((row) => {
      const deleted = row.deletedAt != null;
      const reactedAt = row.updatedAt ?? row.createdAt;
      return {
        userId: row.userId,
        username: publicAccountName(row.username, deleted ? new Date() : null),
        displayName: publicAccountDisplayName(
          row.displayName,
          row.username,
          deleted ? new Date() : null,
        ),
        avatarUrl: deleted ? null : (row.avatarUrl ?? null),
        kind: row.kind as PantunReactionKind,
        reactedAt,
      };
    });
    const last = pageRows[pageRows.length - 1];
    const lastAt = last ? (last.updatedAt ?? last.createdAt) : null;
    return {
      items,
      nextCursor:
        hasMore && last && lastAt
          ? encodeReactionCursor(lastAt, last.id)
          : null,
      hasMore,
    };
  }
}

// Re-export type for callers that import target type from impl path by mistake.
export type { PantunReactionTargetType };
