import { attachCommentRepliesTwoLevel } from '@/shared/comment/comment-threading';
import { and, desc, eq, inArray, lt, or, sql, isNull } from 'drizzle-orm';
import {
  tuturAdatClaps,
  tuturAdatCommentRevisions,
  tuturAdatComments,
  tuturAdatContributions,
  tuturAdatEntryRevisions,
  tuturAdatEntryTags,
  tuturAdatEntries,
  tuturAdatCategories,
  tuturAdatTags,
  users,
} from '@/shared/database/drizzle/schema';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { activeSponsorTierSql } from '@/shared/database/active-sponsor-sql';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  TuturAdatCommentStatus,
  TuturAdatContributionKind,
  TuturAdatContributionStatus,
  TuturAdatEntryStatus,
} from '@/shared/database/drizzle/schema/tutur-adat.schema';
import type {
  TuturAdatEntry,
  TuturAdatComment,
  TuturAdatContribution,
  TuturAdatEntryRevision,
  TuturAdatPayload,
  TuturAdatCategory,
  TuturAdatTag,
} from '../domain/entities/tutur-adat.entity';
import { normalizeTag } from '../application/utils/tutur-adat.utils';
import type {
  TuturAdatCommentListFilter,
  TuturAdatEntryListFilter,
  TuturAdatRepository,
  ContributionListFilter,
  NewTuturAdatCommentInput,
  NewTuturAdatContributionInput,
  NewTuturAdatEntryInput,
  NewTuturAdatRevisionInput,
  UpdateTuturAdatEntryInput,
} from '../domain/repositories/tutur-adat.repository';

const COMMENT_REVISION_CAP = 50;
const ENTRY_REVISION_CAP = 50;

type EntryRow = typeof tuturAdatEntries.$inferSelect;
type CommentRow = typeof tuturAdatComments.$inferSelect;
type ContributionRow = typeof tuturAdatContributions.$inferSelect;
type EntryRevisionRow = typeof tuturAdatEntryRevisions.$inferSelect;

function ftsMatch(terms: string[]): string | null {
  const usable = terms.filter((t) => t.length >= 3 && !t.includes('"'));
  if (usable.length === 0) return null;
  return usable.map((t) => `"${t}"`).join(' OR ');
}

function toTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x));
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toPayload(raw: string): TuturAdatPayload {
  const parsed = JSON.parse(raw) as Partial<TuturAdatPayload>;
  return {
    title: String(parsed.title ?? ''),
    body_md: String(parsed.body_md ?? ''),
    category_id: String(parsed.category_id ?? ''),
    tags: toTags(parsed.tags),
  };
}

function toEntry(row: EntryRow, tags: string[]): TuturAdatEntry {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    bodyMd: row.bodyMd,
    bodyText: row.bodyText,
    categoryId: row.categoryId,
    categoryName: null,
    createdBy: row.createdBy,
    authorUsername: null,
    authorDisplayName: null,
    authorAvatarUrl: null,
    authorDeletedAt: null,
    authorRole: null,
    sponsorTier: null,
    displayedRoleBadge: null,
    status: row.status as TuturAdatEntryStatus,
    tags,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toComment(
  row: CommentRow,
  profile: {
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    userRole: string | null;
    sponsorTier: string | null;
    displayedRoleBadge: string | null;
    authorDeletedAt: Date | null;
    isEdited: boolean;
  },
): TuturAdatComment {
  return {
    id: row.id,
    entryId: row.entryId,
    parentId: row.parentId ?? null,
    userId: row.userId,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    userRole: profile.userRole,
    sponsorTier: profile.sponsorTier,
    displayedRoleBadge: profile.displayedRoleBadge,
    authorDeletedAt: profile.authorDeletedAt,
    body: row.body,
    imageUrl: row.imageUrl,
    status: row.status as TuturAdatCommentStatus,
    isEdited: profile.isEdited,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}



function toContribution(
  row: ContributionRow,
  extra: {
    username: string | null;
    displayName: string | null;
    entrySlug: string | null;
    entryTitle: string | null;
  },
): TuturAdatContribution {
  return {
    id: row.id,
    userId: row.userId,
    username: extra.username,
    displayName: extra.displayName,
    kind: row.kind as TuturAdatContributionKind,
    entryId: row.entryId,
    entrySlug: extra.entrySlug,
    entryTitle: extra.entryTitle,
    payload: toPayload(row.payloadJson),
    baseUpdatedAt: row.baseUpdatedAt,
    status: row.status as TuturAdatContributionStatus,
    resultEntryId: row.resultEntryId,
    revisionNote: row.revisionNote,
    rejectReasonCode: row.rejectReasonCode,
    rejectReasonText: row.rejectReasonText,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    reviewedAt: row.reviewedAt,
  };
}

export class TuturAdatRepositoryImpl implements TuturAdatRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: NewTuturAdatEntryInput): Promise<TuturAdatEntry> {
    const now = new Date();
    const tagMap = await this.ensureTags(input.tags);
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(tuturAdatEntries)
        .values({
          slug: input.slug,
          title: input.title,
          bodyMd: input.bodyMd,
          bodyText: input.bodyText,
          categoryId: input.categoryId,
          createdBy: input.createdBy,
          status: input.status,
          publishedAt: input.status === 'published' ? now : null,
          createdAt: now,
        })
        .returning({ id: tuturAdatEntries.id });
      if (!row) throw new Error('gagal menyimpan entri');
      const tagIds = [...tagMap.values()].map((t) => t.id);
      if (tagIds.length > 0) {
        await tx.insert(tuturAdatEntryTags).values(
          tagIds.map((tagId) => ({ entryId: row.id, tagId, createdAt: now })),
        );
      }
      return row.id;
    });
    const created = await this.findById(id);
    if (!created) throw new Error('entri tidak ditemukan setelah dibuat');
    return created;
  }


  private async loadTagsByEntry(entryIds: string[]): Promise<Map<string, string[]>> {
    if (entryIds.length === 0) return new Map();
    const rows = await this.db
      .select({ entryId: tuturAdatEntryTags.entryId, slug: tuturAdatTags.slug })
      .from(tuturAdatEntryTags)
      .innerJoin(tuturAdatTags, eq(tuturAdatTags.id, tuturAdatEntryTags.tagId))
      .where(inArray(tuturAdatEntryTags.entryId, entryIds));
    const map = new Map<string, string[]>();
    for (const row of rows) {
      const list = map.get(row.entryId);
      if (list) list.push(row.slug);
      else map.set(row.entryId, [row.slug]);
    }
    return map;
  }

  private async fillTags(items: TuturAdatEntry[]): Promise<TuturAdatEntry[]> {
    if (items.length === 0) return [];
    const tagMap = await this.loadTagsByEntry(items.map((a) => a.id));
    for (const a of items) a.tags = tagMap.get(a.id) ?? [];
    return items;
  }

  private async attachTags(rows: EntryRow[]): Promise<TuturAdatEntry[]> {
    if (rows.length === 0) return [];
    const tagMap = await this.loadTagsByEntry(rows.map((r) => r.id));
    return rows.map((row) => toEntry(row, tagMap.get(row.id) ?? []));
  }

  /**
   * Entri + profil penulis live (JOIN users sekali, termasuk role) -
   * pola sama dengan wisata/usaha. Role dipakai untuk `is_verifier` wire.
   */
  private async getArticleWithAuthor(
    key: string,
    by: 'id' | 'slug',
  ): Promise<TuturAdatEntry | null> {
    const [row] = await this.db
      .select({
        article: tuturAdatEntries,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        authorRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
      })
      .from(tuturAdatEntries)
      .leftJoin(users, eq(users.id, tuturAdatEntries.createdBy))
      .where(
        and(
          by === 'id' ? eq(tuturAdatEntries.id, key) : eq(tuturAdatEntries.slug, key),
          sql`${tuturAdatEntries.deletedAt} is null`,
        ),
      )
      .limit(1);
    if (!row) return null;
    const article = toEntry(row.article, []);
    if (row.authorDeletedAt === null) {
      article.authorUsername = row.username;
      article.authorDisplayName = row.displayName;
      article.authorAvatarUrl = row.avatarUrl;
    }
    article.authorDeletedAt = row.authorDeletedAt;
    article.authorRole = row.authorRole;
    if (row.authorDeletedAt === null) {
      article.sponsorTier = row.sponsorTier ?? null;
      article.displayedRoleBadge = row.displayedRoleBadge ?? null;
    } else {
      article.sponsorTier = null;
      article.displayedRoleBadge = null;
    }
    return article;
  }

  async findById(id: string): Promise<TuturAdatEntry | null> {
    const article = await this.getArticleWithAuthor(id, 'id');
    if (!article) return null;
    const [withTags] = await this.fillTags([article]);
    return withTags ?? null;
  }

  async findBySlug(slug: string): Promise<TuturAdatEntry | null> {
    const article = await this.getArticleWithAuthor(slug, 'slug');
    if (!article) return null;
    const [withTags] = await this.fillTags([article]);
    return withTags ?? null;
  }

  async findExistingSlugs(slugs: string[]): Promise<Set<string>> {
    const unique = [...new Set(slugs.filter((s) => s.trim().length > 0))];
    if (unique.length === 0) return new Set();
    const rows = await this.db
      .select({ slug: tuturAdatEntries.slug })
      .from(tuturAdatEntries)
      .where(and(inArray(tuturAdatEntries.slug, unique), isNull(tuturAdatEntries.deletedAt)));
    return new Set(rows.map((r) => r.slug));
  }

  async list(filter: TuturAdatEntryListFilter): Promise<CursorPage<TuturAdatEntry>> {
    const limit = filter.limit;
    const conditions = [sql`${tuturAdatEntries.deletedAt} is null`];
    if (filter.status) conditions.push(eq(tuturAdatEntries.status, filter.status));
    if (filter.categoryId) conditions.push(eq(tuturAdatEntries.categoryId, filter.categoryId));
    if (filter.tags && filter.tags.length > 0) {
      // Satu subquery IN untuk semua slug tag (bukan per tag).
      conditions.push(
        sql`${tuturAdatEntries.id} IN (
          SELECT at.entry_id FROM tutur_adat_entry_tags at
          INNER JOIN tutur_adat_tags t ON t.id = at.tag_id
          WHERE t.slug IN (${sql.join(
            filter.tags.map((t) => sql`${t}`),
            sql`, `,
          )})
        )`,
      );
    }
    // Cursor tidak ketemu → halaman kosong (jangan jatuh ke page 1).
    if (filter.cursor) {
      const [row] = await this.db
        .select({ id: tuturAdatEntries.id, createdAt: tuturAdatEntries.createdAt })
        .from(tuturAdatEntries)
        .where(eq(tuturAdatEntries.id, filter.cursor))
        .limit(1);
      if (!row) {
        return { items: [], nextCursor: null, hasMore: false };
      }
      conditions.push(
        or(
          lt(tuturAdatEntries.createdAt, row.createdAt),
          and(eq(tuturAdatEntries.createdAt, row.createdAt), lt(tuturAdatEntries.id, row.id)),
        )!,
      );
    }

    // FTS / LIKE: hasil pencarian jadi prefilter id, tetap satu query list.
    if (filter.q && filter.q.trim().length > 0) {
      const terms = [
        ...new Set(filter.q.trim().toLowerCase().split(/\s+/).filter(Boolean)),
      ].slice(0, 5);
      const match = ftsMatch(terms);
      if (match) {
        conditions.push(
          sql`${tuturAdatEntries.id} IN (
            SELECT owner_id FROM tutur_adat_entries_search_fts
            WHERE tutur_adat_entries_search_fts MATCH ${match}
          )`,
        );
      } else if (terms.length > 0) {
        const like = `%${terms[0]}%`;
        conditions.push(
          sql`(${tuturAdatEntries.title} LIKE ${like} OR ${tuturAdatEntries.bodyText} LIKE ${like})`,
        );
      }
    }

    const rows = await this.db
      .select()
      .from(tuturAdatEntries)
      .where(and(...conditions))
      .orderBy(desc(tuturAdatEntries.createdAt), desc(tuturAdatEntries.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items = await this.attachTags(page);
    return {
      items,
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
      hasMore,
    };
  }


  async update(
    id: string,
    patch: UpdateTuturAdatEntryInput,
  ): Promise<TuturAdatEntry | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const now = new Date();
    const values: Record<string, unknown> = { updatedAt: now };
    if (patch.title !== undefined) values.title = patch.title;
    if (patch.bodyMd !== undefined) values.bodyMd = patch.bodyMd;
    if (patch.bodyText !== undefined) values.bodyText = patch.bodyText;
    if (patch.categoryId !== undefined) values.categoryId = patch.categoryId;
    if (patch.status !== undefined) {
      values.status = patch.status;
      if (patch.status === 'published' && !existing.publishedAt) {
        values.publishedAt = now;
      }
    }

    await this.db
      .update(tuturAdatEntries)
      .set(values)
      .where(eq(tuturAdatEntries.id, id));

    if (patch.tags !== undefined) {
      const tagMap = await this.ensureTags(patch.tags);
      await this.setEntryTags(
        id,
        [...tagMap.values()].map((t) => t.id),
      );
    }

    return this.findById(id);
  }

  async updateWithRevision(input: {
    id: string;
    patch: UpdateTuturAdatEntryInput;
    revision: NewTuturAdatRevisionInput;
  }): Promise<TuturAdatEntry | null> {
    const now = new Date();
    const patch = input.patch;
    const tagMap =
      patch.tags !== undefined ? await this.ensureTags(patch.tags) : null;

    const updated = await this.db.transaction(async (tx) => {
      await tx.insert(tuturAdatEntryRevisions).values({
        entryId: input.revision.entryId,
        editorId: input.revision.editorId,
        contributionId: input.revision.contributionId,
        title: input.revision.previous.title,
        bodyMd: input.revision.previous.bodyMd,
        categoryId: input.revision.previous.categoryId,
        tagsJson: JSON.stringify(input.revision.previous.tags),
        changeNote: input.revision.changeNote,
        createdAt: now,
      });
      const revisions = await tx
        .select({ id: tuturAdatEntryRevisions.id })
        .from(tuturAdatEntryRevisions)
        .where(eq(tuturAdatEntryRevisions.entryId, input.revision.entryId))
        .orderBy(desc(tuturAdatEntryRevisions.createdAt));
      const excess = revisions.slice(ENTRY_REVISION_CAP);
      if (excess.length > 0) {
        await tx
          .delete(tuturAdatEntryRevisions)
          .where(inArray(tuturAdatEntryRevisions.id, excess.map((r) => r.id)));
      }

      const [row] = await tx
        .update(tuturAdatEntries)
        .set({
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.bodyMd !== undefined ? { bodyMd: patch.bodyMd } : {}),
          ...(patch.bodyText !== undefined ? { bodyText: patch.bodyText } : {}),
          ...(patch.categoryId !== undefined
            ? { categoryId: patch.categoryId }
            : {}),
          ...(patch.status !== undefined
            ? {
                status: patch.status,
                ...(patch.status === 'published' ? { publishedAt: now } : {}),
              }
            : {}),
          updatedAt: now,
        })
        .where(
          and(
            eq(tuturAdatEntries.id, input.id),
            sql`${tuturAdatEntries.deletedAt} is null`,
          ),
        )
        .returning({ id: tuturAdatEntries.id });
      if (!row) return null;

      if (tagMap) {
        await tx
          .delete(tuturAdatEntryTags)
          .where(eq(tuturAdatEntryTags.entryId, row.id));
        const tagIds = [...tagMap.values()].map((t) => t.id);
        if (tagIds.length > 0) {
          await tx.insert(tuturAdatEntryTags).values(
            tagIds.map((tagId) => ({
              entryId: row.id,
              tagId,
              createdAt: now,
            })),
          );
        }
      }
      return row.id;
    });

    if (!updated) return null;
    return this.findById(updated);
  }

  async listRevisions(entryId: string): Promise<TuturAdatEntryRevision[]> {
    const rows = await this.db
      .select({ rev: tuturAdatEntryRevisions, username: users.username })
      .from(tuturAdatEntryRevisions)
      .leftJoin(users, eq(users.id, tuturAdatEntryRevisions.editorId))
      .where(eq(tuturAdatEntryRevisions.entryId, entryId))
      .orderBy(desc(tuturAdatEntryRevisions.createdAt));
    return rows.map(({ rev, username }) => this.toEntryRevision(rev, username));
  }

  async findRevision(
    entryId: string,
    revisionId: string,
  ): Promise<TuturAdatEntryRevision | null> {
    const [row] = await this.db
      .select({ rev: tuturAdatEntryRevisions, username: users.username })
      .from(tuturAdatEntryRevisions)
      .leftJoin(users, eq(users.id, tuturAdatEntryRevisions.editorId))
      .where(
        and(
          eq(tuturAdatEntryRevisions.id, revisionId),
          eq(tuturAdatEntryRevisions.entryId, entryId),
        ),
      )
      .limit(1);
    return row ? this.toEntryRevision(row.rev, row.username) : null;
  }

  private toEntryRevision(
    row: EntryRevisionRow,
    username: string | null,
  ): TuturAdatEntryRevision {
    return {
      id: row.id,
      entryId: row.entryId,
      editorId: row.editorId,
      editorUsername: username,
      contributionId: row.contributionId,
      title: row.title,
      bodyMd: row.bodyMd,
      categoryId: row.categoryId,
      tags: toTags(row.tagsJson),
      changeNote: row.changeNote,
      createdAt: row.createdAt,
    };
  }

  async getUserClapCount(userId: string, entryId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: tuturAdatClaps.count })
      .from(tuturAdatClaps)
      .where(
        and(
          eq(tuturAdatClaps.userId, userId),
          eq(tuturAdatClaps.entryId, entryId),
        ),
      )
      .limit(1);
    return row?.count ?? 0;
  }

  async sumClapTotal(entryId: string): Promise<number> {
    const [row] = await this.db
      .select({
        total: sql<number>`coalesce(sum(${tuturAdatClaps.count}), 0)`.mapWith(
          Number,
        ),
      })
      .from(tuturAdatClaps)
      .where(eq(tuturAdatClaps.entryId, entryId));
    return row?.total ?? 0;
  }

  async setClapCount(
    userId: string,
    entryId: string,
    count: number,
  ): Promise<{ myCount: number; clapTotal: number }> {
    const safe = Math.min(50, Math.max(0, Math.floor(count)));
    const now = new Date();
    if (safe === 0) {
      await this.db
        .delete(tuturAdatClaps)
        .where(
          and(
            eq(tuturAdatClaps.userId, userId),
            eq(tuturAdatClaps.entryId, entryId),
          ),
        );
    } else {
      const existing = await this.db
        .select({ id: tuturAdatClaps.id })
        .from(tuturAdatClaps)
        .where(
          and(
            eq(tuturAdatClaps.userId, userId),
            eq(tuturAdatClaps.entryId, entryId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        await this.db
          .update(tuturAdatClaps)
          .set({ count: safe, updatedAt: now })
          .where(eq(tuturAdatClaps.id, existing[0]!.id));
      } else {
        await this.db
          .insert(tuturAdatClaps)
          .values({
            userId,
            entryId,
            count: safe,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();
        await this.db
          .update(tuturAdatClaps)
          .set({ count: safe, updatedAt: now })
          .where(
            and(
              eq(tuturAdatClaps.userId, userId),
              eq(tuturAdatClaps.entryId, entryId),
            ),
          );
      }
    }
    const [totalRow] = await this.db
      .select({
        total: sql<number>`coalesce(sum(${tuturAdatClaps.count}), 0)`.mapWith(
          Number,
        ),
      })
      .from(tuturAdatClaps)
      .where(eq(tuturAdatClaps.entryId, entryId));
    return {
      myCount: safe,
      clapTotal: totalRow?.total ?? 0,
    };
  }

  async setStatus(
    id: string,
    status: 'draft' | 'published' | 'archived',
    _actorId: string,
  ): Promise<TuturAdatEntry | null> {
    const now = new Date();
    const [row] = await this.db
      .update(tuturAdatEntries)
      .set({
        status,
        ...(status === 'published' ? { publishedAt: now } : {}),
        updatedAt: now,
      })
      .where(and(eq(tuturAdatEntries.id, id), sql`${tuturAdatEntries.deletedAt} is null`))
      .returning({ id: tuturAdatEntries.id });
    if (!row) return null;
    return this.findById(row.id);
  }

  async markDeleted(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(tuturAdatEntries)
      .set({ deletedAt: new Date(), deletedBy: actorId, status: 'archived' })
      .where(and(eq(tuturAdatEntries.id, id), sql`${tuturAdatEntries.deletedAt} is null`))
      .returning({ id: tuturAdatEntries.id });
    return Boolean(row);
  }

  async searchPublished(q: string, limit: number): Promise<TuturAdatEntry[]> {
    const terms = [
      ...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean)),
    ].slice(0, 5);
    if (terms.length === 0) return [];
    const match = ftsMatch(terms);
    // ponytail: FTS lewat raw SQL hanya ambil id; hydrate lewat drizzle (camelCase).
    let ids: string[] = [];
    if (match) {
      const hits = await this.db.all<{ owner_id: string }>(sql`
        SELECT owner_id FROM tutur_adat_entries_search_fts
        WHERE tutur_adat_entries_search_fts MATCH ${match}
        LIMIT ${limit}
      `);
      ids = hits.map((h) => h.owner_id);
    } else {
      const hits = await this.db
        .select({ id: tuturAdatEntries.id })
        .from(tuturAdatEntries)
        .where(
          and(
            eq(tuturAdatEntries.status, 'published'),
            isNull(tuturAdatEntries.deletedAt),
            or(
              sql`${tuturAdatEntries.title} LIKE ${`%${terms[0]}%`}`,
              sql`${tuturAdatEntries.bodyText} LIKE ${`%${terms[0]}%`}`,
            ),
          ),
        )
        .orderBy(desc(tuturAdatEntries.createdAt))
        .limit(limit);
      ids = hits.map((h) => h.id);
    }
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(tuturAdatEntries)
      .where(
        and(
          inArray(tuturAdatEntries.id, ids),
          eq(tuturAdatEntries.status, 'published'),
          isNull(tuturAdatEntries.deletedAt),
        ),
      );
    return this.attachTags(rows);
  }

  // ------------------------------------------------------------- kategori

  async listCategories(): Promise<TuturAdatCategory[]> {
    const rows = await this.db
      .select()
      .from(tuturAdatCategories)
      .where(eq(tuturAdatCategories.status, 'published'))
      .orderBy(tuturAdatCategories.sortOrder, tuturAdatCategories.name);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      sortOrder: r.sortOrder,
    }));
  }

  async listTags(q: string | undefined, limit: number): Promise<TuturAdatTag[]> {
    const raw = q?.trim();
    let where: ReturnType<typeof sql> | undefined;
    if (raw && raw.length > 0) {
      const qSlug = normalizeTag(raw);
      // Query hanya punct (`!!!`) → tidak ada slug; jangan jatuh ke "semua tag".
      if (!qSlug) return [];
      where = sql`${tuturAdatTags.slug} LIKE ${`%${qSlug}%`}`;
    }
    const query = this.db
      .select({ id: tuturAdatTags.id, slug: tuturAdatTags.slug, name: tuturAdatTags.name })
      .from(tuturAdatTags)
      .orderBy(tuturAdatTags.slug)
      .limit(limit);
    const rows = where ? await query.where(where) : await query;
    return rows;
  }

  async ensureTags(slugs: string[]): Promise<Map<string, TuturAdatTag>> {
    const unique = [
      ...new Set(
        slugs
          .map((s) => normalizeTag(s))
          .filter((s): s is string => Boolean(s)),
      ),
    ];
    const map = new Map<string, TuturAdatTag>();
    if (unique.length === 0) return map;
    const existing = await this.db
      .select()
      .from(tuturAdatTags)
      .where(inArray(tuturAdatTags.slug, unique));
    for (const row of existing) {
      map.set(row.slug, { id: row.id, slug: row.slug, name: row.name });
    }
    const missing = unique.filter((slug) => !map.has(slug));
    if (missing.length > 0) {
      const inserted = await this.db
        .insert(tuturAdatTags)
        .values(
          missing.map((slug) => ({
            slug,
            name: slug.replace(/-/g, ' '),
            createdAt: new Date(),
          })),
        )
        .onConflictDoNothing()
        .returning();
      for (const row of inserted) {
        map.set(row.slug, { id: row.id, slug: row.slug, name: row.name });
      }
      // Baris yang kalah race: ambil ulang sekali (bukan loop per slug).
      const stillMissing = unique.filter((slug) => !map.has(slug));
      if (stillMissing.length > 0) {
        const refetched = await this.db
          .select()
          .from(tuturAdatTags)
          .where(inArray(tuturAdatTags.slug, stillMissing));
        for (const row of refetched) {
          map.set(row.slug, { id: row.id, slug: row.slug, name: row.name });
        }
      }
    }
    return map;
  }

  async setEntryTags(entryId: string, tagIds: string[]): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx.delete(tuturAdatEntryTags).where(eq(tuturAdatEntryTags.entryId, entryId));
      if (tagIds.length > 0) {
        await tx
          .insert(tuturAdatEntryTags)
          .values(tagIds.map((tagId) => ({ entryId, tagId, createdAt: now })));
      }
    });
  }

  async createComment(input: NewTuturAdatCommentInput): Promise<TuturAdatComment> {
    const [row] = await this.db
      .insert(tuturAdatComments)
      .values({
        entryId: input.entryId,
        parentId: input.parentId ?? null,
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal,
        imageUrl: input.imageUrl ?? null,
        createdAt: new Date(),
      })
      .returning();
    if (!row) throw new Error('gagal menyimpan komentar');
    const comment = await this.findCommentById(row.id);
    if (!comment) throw new Error('komentar tidak ditemukan setelah dibuat');
    return comment;
  }

  async findCommentById(id: string): Promise<TuturAdatComment | null> {
    const [row] = await this.db
      .select({
        c: tuturAdatComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: sql<boolean>`EXISTS (
          SELECT 1 FROM ${tuturAdatCommentRevisions}
          WHERE ${tuturAdatCommentRevisions.commentId} = ${tuturAdatComments.id}
        )`,
      })
      .from(tuturAdatComments)
      .leftJoin(users, eq(users.id, tuturAdatComments.userId))
      .where(eq(tuturAdatComments.id, id))
      .limit(1);
    if (!row) return null;
    return toComment(row.c, {
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
      authorDeletedAt: row.authorDeletedAt,
      isEdited: Boolean(row.isEdited),
    });
  }

  async listComments(
    entryId: string,
    filter: TuturAdatCommentListFilter,
  ): Promise<CursorPage<TuturAdatComment>> {
    const limit = filter.limit;
    const conditions = [eq(tuturAdatComments.entryId, entryId), isNull(tuturAdatComments.parentId)];
    if (filter.status) conditions.push(eq(tuturAdatComments.status, filter.status));
    if (filter.cursor) conditions.push(lt(tuturAdatComments.id, filter.cursor));

        const blockFilter = authorNotBlockedByViewer(filter.viewerId, tuturAdatComments.userId);
    if (blockFilter) conditions.push(blockFilter);

const rows = await this.db
      .select({
        c: tuturAdatComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: sql<boolean>`EXISTS (
          SELECT 1 FROM ${tuturAdatCommentRevisions}
          WHERE ${tuturAdatCommentRevisions.commentId} = ${tuturAdatComments.id}
        )`,
      })
      .from(tuturAdatComments)
      .leftJoin(users, eq(users.id, tuturAdatComments.userId))
      .where(and(...conditions))
      .orderBy(desc(tuturAdatComments.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const tops = page.map((row) =>
      toComment(row.c, {
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
        authorDeletedAt: row.authorDeletedAt,
        isEdited: Boolean(row.isEdited),
      }),
    );
    const topIds = tops.map((t) => t.id);
    let replies: TuturAdatComment[] = [];
    if (topIds.length > 0) {
      const replyConds = [inArray(tuturAdatComments.parentId, topIds)];
      if (filter.status) replyConds.push(eq(tuturAdatComments.status, filter.status));
      const replyBlock = authorNotBlockedByViewer(filter.viewerId, tuturAdatComments.userId);
      if (replyBlock) replyConds.push(replyBlock);
      const replyRows = await this.db
        .select({
          c: tuturAdatComments,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          authorDeletedAt: users.deletedAt,
          userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
          isEdited: sql<boolean>`EXISTS (
            SELECT 1 FROM ${ tuturAdatCommentRevisions }
            WHERE ${ tuturAdatCommentRevisions.commentId } = ${ tuturAdatComments.id }
          )`,
        })
        .from(tuturAdatComments)
        .leftJoin(users, eq(users.id, tuturAdatComments.userId))
        .where(and(...replyConds))
        .orderBy(tuturAdatComments.createdAt, tuturAdatComments.id);
      replies = replyRows.map((row) =>
        toComment(row.c, {
          username: row.username,
          displayName: row.displayName,
          avatarUrl: row.avatarUrl,
          userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
          authorDeletedAt: row.authorDeletedAt,
          isEdited: Boolean(row.isEdited),
        }),
      );
    }
    return {
      items: attachCommentRepliesTwoLevel(tops, replies),
      nextCursor: hasMore ? (page[page.length - 1]?.c.id ?? null) : null,
      hasMore,
    };
  }

  async updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<TuturAdatComment | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ body: tuturAdatComments.body })
        .from(tuturAdatComments)
        .where(eq(tuturAdatComments.id, input.commentId))
        .limit(1);
      if (!current) return null;

      await tx.insert(tuturAdatCommentRevisions).values({
        commentId: input.commentId,
        editorId: input.editorId,
        body: current.body,
        createdAt: now,
      });
      const revisions = await tx
        .select({ id: tuturAdatCommentRevisions.id })
        .from(tuturAdatCommentRevisions)
        .where(eq(tuturAdatCommentRevisions.commentId, input.commentId))
        .orderBy(desc(tuturAdatCommentRevisions.createdAt));
      const excess = revisions.slice(COMMENT_REVISION_CAP);
      if (excess.length > 0) {
        await tx
          .delete(tuturAdatCommentRevisions)
          .where(inArray(tuturAdatCommentRevisions.id, excess.map((r) => r.id)));
      }

      const [row] = await tx
        .update(tuturAdatComments)
        .set({ body: input.body, updatedAt: now })
        .where(
          and(
            eq(tuturAdatComments.id, input.commentId),
            eq(tuturAdatComments.status, 'published'),
            eq(tuturAdatComments.userId, input.editorId),
          ),
        )
        .returning({ id: tuturAdatComments.id });
      return row?.id ?? null;
    });
    if (!updated) return null;
    return this.findCommentById(updated);
  }

  async markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(tuturAdatComments)
      .set({ status: 'deleted_by_author', deletedAt: new Date() })
      .where(
        and(
          eq(tuturAdatComments.id, id),
          eq(tuturAdatComments.userId, actorId),
          eq(tuturAdatComments.status, 'published'),
        ),
      )
      .returning({ id: tuturAdatComments.id });
    return Boolean(row);
  }

  async takedownComment(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(tuturAdatComments)
      .set({
        status: 'taken_down',
        reviewedBy: actorId,
        reviewedAt: new Date(),
      })
      .where(and(eq(tuturAdatComments.id, id), eq(tuturAdatComments.status, 'published')))
      .returning({ id: tuturAdatComments.id });
    return Boolean(row);
  }

  async commentTargetExists(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: tuturAdatComments.id })
      .from(tuturAdatComments)
      .where(
        and(eq(tuturAdatComments.id, id), eq(tuturAdatComments.status, 'published')),
      )
      .limit(1);
    return Boolean(row);
  }

  async entryTargetExists(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: tuturAdatEntries.id })
      .from(tuturAdatEntries)
      .where(
        and(
          eq(tuturAdatEntries.id, id),
          eq(tuturAdatEntries.status, 'published'),
          sql`${tuturAdatEntries.deletedAt} is null`,
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async createContribution(
    input: NewTuturAdatContributionInput,
  ): Promise<TuturAdatContribution> {
    const [row] = await this.db
      .insert(tuturAdatContributions)
      .values({
        userId: input.userId,
        kind: input.kind,
        entryId: input.entryId,
        payloadJson: JSON.stringify(input.payload),
        baseUpdatedAt: input.baseUpdatedAt,
        createdAt: new Date(),
      })
      .returning();
    if (!row) throw new Error('gagal menyimpan usulan');
    const found = await this.findContributionById(row.id);
    if (!found) throw new Error('usulan tidak ditemukan setelah dibuat');
    return found;
  }

  async findContributionById(id: string): Promise<TuturAdatContribution | null> {
    const [row] = await this.db
      .select({
        c: tuturAdatContributions,
        username: users.username,
        displayName: users.displayName,
        entrySlug: tuturAdatEntries.slug,
        entryTitle: tuturAdatEntries.title,
      })
      .from(tuturAdatContributions)
      .leftJoin(users, eq(users.id, tuturAdatContributions.userId))
      .leftJoin(tuturAdatEntries, eq(tuturAdatEntries.id, tuturAdatContributions.entryId))
      .where(eq(tuturAdatContributions.id, id))
      .limit(1);
    if (!row) return null;
    return toContribution(row.c, {
      username: row.username,
      displayName: row.displayName,
      entrySlug: row.entrySlug,
      entryTitle: row.entryTitle,
    });
  }

  async listContributions(
    filter: ContributionListFilter,
  ): Promise<CursorPage<TuturAdatContribution>> {
    const limit = filter.limit;
    const conditions: ReturnType<typeof eq>[] = [];
    if (filter.userId) conditions.push(eq(tuturAdatContributions.userId, filter.userId));
    if (filter.status) conditions.push(eq(tuturAdatContributions.status, filter.status));
    if (filter.cursor) conditions.push(lt(tuturAdatContributions.id, filter.cursor));

    const rows = await this.db
      .select({
        c: tuturAdatContributions,
        username: users.username,
        displayName: users.displayName,
        entrySlug: tuturAdatEntries.slug,
        entryTitle: tuturAdatEntries.title,
      })
      .from(tuturAdatContributions)
      .leftJoin(users, eq(users.id, tuturAdatContributions.userId))
      .leftJoin(tuturAdatEntries, eq(tuturAdatEntries.id, tuturAdatContributions.entryId))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(tuturAdatContributions.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((row) =>
        toContribution(row.c, {
          username: row.username,
          displayName: row.displayName,
          entrySlug: row.entrySlug,
          entryTitle: row.entryTitle,
        }),
      ),
      nextCursor: hasMore ? (page[page.length - 1]?.c.id ?? null) : null,
      hasMore,
    };
  }

  async setContributionStatus(input: {
    id: string;
    status: 'pending' | 'needs_revision' | 'approved' | 'rejected';
    revisionNote?: string | null;
    rejectReasonCode?: string | null;
    rejectReasonText?: string | null;
    resultEntryId?: string | null;
  }): Promise<TuturAdatContribution | null> {
    const [row] = await this.db
      .update(tuturAdatContributions)
      .set({
        status: input.status,
        revisionNote: input.revisionNote ?? null,
        rejectReasonCode: input.rejectReasonCode ?? null,
        rejectReasonText: input.rejectReasonText ?? null,
        resultEntryId: input.resultEntryId ?? null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tuturAdatContributions.id, input.id))
      .returning({ id: tuturAdatContributions.id });
    if (!row) return null;
    return this.findContributionById(row.id);
  }

  async updateContributionPayload(input: {
    id: string;
    payload: TuturAdatPayload;
    resetToPending: boolean;
  }): Promise<TuturAdatContribution | null> {
    const [row] = await this.db
      .update(tuturAdatContributions)
      .set({
        payloadJson: JSON.stringify(input.payload),
        updatedAt: new Date(),
        ...(input.resetToPending
          ? {
              status: 'pending' as const,
              revisionNote: null,
              rejectReasonCode: null,
              rejectReasonText: null,
              reviewedAt: null,
            }
          : {}),
      })
      .where(eq(tuturAdatContributions.id, input.id))
      .returning({ id: tuturAdatContributions.id });
    if (!row) return null;
    return this.findContributionById(row.id);
  }

  async clearActiveEdit(entryId: string, userId: string): Promise<void> {
    // Index partial unik hanya menjaga status aktif; setelah approve/reject
    // baris tetap ada sebagai riwayat, jadi tidak perlu update apa pun.
    // Method dipertahankan untuk kejelasan alur use case.
    void entryId;
    void userId;
  }

  async hasActiveEditByOthers(entryId: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: tuturAdatContributions.id })
      .from(tuturAdatContributions)
      .where(
        and(
          eq(tuturAdatContributions.entryId, entryId),
          eq(tuturAdatContributions.kind, 'edit'),
          sql`${tuturAdatContributions.status} in ('pending','needs_revision')`,
          sql`${tuturAdatContributions.userId} <> ${userId}`,
        ),
      )
      .limit(1);
    return Boolean(row);
  }
}
