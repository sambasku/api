import { and, desc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  JINYE_REACTION_KINDS,
  jinyeReactions,
  type JinyeReactionKind,
} from '@/shared/database/drizzle/schema/jinye-reactions.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  JinyeReactionRepository,
  JinyeReactionSummary,
  JinyeReactor,
} from '../domain/repositories/jinye-reaction.repository';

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

export class JinyeReactionRepositoryImpl implements JinyeReactionRepository {
  constructor(private readonly db: AppDatabase) {}

  async getSummary(input: {
    jinyeId: string;
    viewerUserId?: string | null;
  }): Promise<JinyeReactionSummary> {
    const rows = await this.db
      .select({
        kind: jinyeReactions.kind,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(jinyeReactions)
      .where(eq(jinyeReactions.jinyeId, input.jinyeId))
      .groupBy(jinyeReactions.kind);

    const countsByKind: Partial<Record<JinyeReactionKind, number>> = {};
    let total = 0;
    for (const row of rows) {
      const kind = row.kind as JinyeReactionKind;
      if (!JINYE_REACTION_KINDS.includes(kind)) continue;
      countsByKind[kind] = row.count;
      total += row.count;
    }

    let myKind: JinyeReactionKind | null = null;
    if (input.viewerUserId) {
      const mine = await this.db
        .select({ kind: jinyeReactions.kind })
        .from(jinyeReactions)
        .where(
          and(
            eq(jinyeReactions.jinyeId, input.jinyeId),
            eq(jinyeReactions.userId, input.viewerUserId),
          ),
        )
        .limit(1);
      if (mine[0]?.kind) {
        myKind = mine[0].kind as JinyeReactionKind;
      }
    }

    return { countsByKind, total, myKind };
  }

  async upsert(input: {
    jinyeId: string;
    userId: string;
    kind: JinyeReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: JinyeReactionKind | null;
  }> {
    const existing = await this.db
      .select({ kind: jinyeReactions.kind })
      .from(jinyeReactions)
      .where(
        and(
          eq(jinyeReactions.jinyeId, input.jinyeId),
          eq(jinyeReactions.userId, input.userId),
        ),
      )
      .limit(1);

    const previousKind = (existing[0]?.kind as JinyeReactionKind | undefined) ?? null;

    if (previousKind === input.kind) {
      return { inserted: false, previousKind };
    }

    const now = new Date();
    if (previousKind == null) {
      await this.db.insert(jinyeReactions).values({
        jinyeId: input.jinyeId,
        userId: input.userId,
        kind: input.kind,
        createdAt: now,
        updatedAt: null,
      });
      return { inserted: true, previousKind: null };
    }

    await this.db
      .update(jinyeReactions)
      .set({ kind: input.kind, updatedAt: now })
      .where(
        and(
          eq(jinyeReactions.jinyeId, input.jinyeId),
          eq(jinyeReactions.userId, input.userId),
        ),
      );
    return { inserted: false, previousKind };
  }

  async delete(input: {
    jinyeId: string;
    userId: string;
  }): Promise<boolean> {
    const deleted = await this.db
      .delete(jinyeReactions)
      .where(
        and(
          eq(jinyeReactions.jinyeId, input.jinyeId),
          eq(jinyeReactions.userId, input.userId),
        ),
      )
      .returning({ id: jinyeReactions.id });
    return deleted.length > 0;
  }

  async listReactors(input: {
    jinyeId: string;
    kind?: JinyeReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<JinyeReactor>> {
    const limit = Math.min(Math.max(input.limit || 20, 1), 50);
    const cur = decodeReactionCursor(input.cursor);
    const conds = [eq(jinyeReactions.jinyeId, input.jinyeId)];
    if (input.kind) {
      conds.push(eq(jinyeReactions.kind, input.kind));
    }
    if (cur) {
      conds.push(
        sql`(${jinyeReactions.updatedAt} is not null and ${jinyeReactions.updatedAt} < ${cur.at}) or (${jinyeReactions.updatedAt} is null and ${jinyeReactions.createdAt} < ${cur.at}) or (coalesce(${jinyeReactions.updatedAt}, ${jinyeReactions.createdAt}) = ${cur.at} and ${jinyeReactions.id} < ${cur.id})`,
      );
    }
    const blockFilter = authorNotBlockedByViewer(
      input.viewerUserId,
      jinyeReactions.userId,
    );
    if (blockFilter) conds.push(blockFilter);

    const rows = await this.db
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        kind: jinyeReactions.kind,
        createdAt: jinyeReactions.createdAt,
        updatedAt: jinyeReactions.updatedAt,
        id: jinyeReactions.id,
      })
      .from(jinyeReactions)
      .innerJoin(users, eq(users.id, jinyeReactions.userId))
      .where(and(...conds))
      .orderBy(
        desc(sql`coalesce(${jinyeReactions.updatedAt}, ${jinyeReactions.createdAt})`),
        desc(jinyeReactions.id),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items: JinyeReactor[] = pageRows.map((row) => {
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
        kind: row.kind as JinyeReactionKind,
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