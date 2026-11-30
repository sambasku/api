import { and, desc, eq, getTableColumns, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  searchDaily,
  searchMisses,
  searchMissSearchers,
  userSkips,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { isUniqueViolation } from '@/shared/database/drizzle/sqlite-errors';
import { ConflictError } from '@/shared/errors/app-error';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { SearchMiss, SearchMissDirection } from '../domain/entities/search-miss.entity';
import { normalizeSearchMissTerm } from '../domain/normalize-term';
import { isSearchMissJunkTerm } from '../domain/quality-gate';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type {
  SearchMissListFilter,
  SearchMissRepository,
  SearchMissUpdatePatch,
} from '../domain/repositories/search-miss.repository';
import {
  syncSearchMissFlagsById,
  syncSearchMissFlagsForPublishedWord,
} from './sync-search-miss-flags';

// Re-export supaya caller lama (SearchWordsUseCase) tetap bisa import dari sini
export const normalizeTerm = normalizeSearchMissTerm;

// Antrean usulan kata baru yang menaut miss ini (contributions.search_miss_id,
// status pending - belum ada keputusan review). Subquery skalar di SELECT
// utama: tidak menambah jumlah query (tetap hemat subrequest Worker) dan
// tidak merusak keyset pagination ORDER BY id.
//
// PENTING: kolom LUAR wajib ditulis qualified (`search_misses.id`). `${searchMisses.id}`
// dirender Drizzle sebagai `"id"` polos - di subquery yang punya tabel
// `contributions c` (kolom `id` juga ada) nama itu ter-resolve ke `c.id`,
// hasilnya selalu 0.
const pendingCountSql = sql<number>`(
  SELECT COUNT(*) FROM contributions c
  WHERE c.search_miss_id = search_misses.id
    AND c.status = 'pending'
    AND c.deleted_at IS NULL
)`;

const pendingOldestIdSql = sql<string | null>`(
  SELECT c.id FROM contributions c
  WHERE c.search_miss_id = search_misses.id
    AND c.status = 'pending'
    AND c.deleted_at IS NULL
  ORDER BY c.created_at ASC
  LIMIT 1
)`;

export class SearchMissRepositoryImpl implements SearchMissRepository {
  constructor(private readonly db: AppDatabase) {}

  async record(input: {
    term: string;
    direction: SearchMissDirection;
    searcherId?: string;
    preferVisible?: boolean;
  }): Promise<{ id: string; becameVisible: boolean } | null> {
    const term = normalizeTerm(input.term);
    if (!term) return null;
    // Defense in depth: angka/simbol polos tidak masuk tabel miss.
    if (isSearchMissJunkTerm(term)) return null;

    const preferVisible = input.preferVisible === true;
    const now = new Date();

    // Upsert manual (select → update|insert), BUKAN onConflictDoUpdate.
    // Staging sqld pernah kehilangan UNIQUE (term, direction); Drizzle
    // `ON CONFLICT (term, direction)` lalu gagal total - termasuk insert
    // pertama - dengan SQLITE_UNKNOWN "ON CONFLICT clause does not match
    // any PRIMARY KEY or UNIQUE constraint". Error di-swallow di use case
    // → search 0 hasil tanpa baris miss (log "gagal mencatat search miss").
    const [existing] = await this.db
      .select({ id: searchMisses.id })
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.term, term),
          eq(searchMisses.direction, input.direction),
        ),
      )
      .limit(1);

    let missId: string | undefined;
    let becameVisible = false;

    if (existing) {
      // Conflict path: naikkan hit, hidupkan lagi kalau sempat di-dismiss.
      // JANGAN reset is_visible (14-api §7 / G3).
      await this.db
        .update(searchMisses)
        .set({
          hitCount: sql`${searchMisses.hitCount} + 1`,
          lastSearchedAt: now,
          updatedAt: now,
          deletedAt: null,
          deletedBy: null,
        })
        .where(eq(searchMisses.id, existing.id));
      missId = existing.id;
    } else {
      try {
        const rows = await this.db
          .insert(searchMisses)
          .values({
            term,
            direction: input.direction,
            // G3: insert baru boleh langsung tayang; default tetap false.
            isVisible: preferVisible,
            lastSearchedAt: now,
            createdAt: now,
          })
          .returning({ id: searchMisses.id });
        missId = rows[0]?.id;
        becameVisible = preferVisible;
      } catch (err) {
        // Race: request lain insert term yang sama lebih dulu.
        if (!isUniqueViolation(err)) throw err;
        const [raced] = await this.db
          .select({ id: searchMisses.id })
          .from(searchMisses)
          .where(
            and(
              eq(searchMisses.term, term),
              eq(searchMisses.direction, input.direction),
            ),
          )
          .limit(1);
        if (!raced) throw err;
        await this.db
          .update(searchMisses)
          .set({
            hitCount: sql`${searchMisses.hitCount} + 1`,
            lastSearchedAt: now,
            updatedAt: now,
            deletedAt: null,
            deletedBy: null,
          })
          .where(eq(searchMisses.id, raced.id));
        missId = raced.id;
        becameVisible = false;
      }
    }

    if (!missId) {
      const [fallback] = await this.db
        .select({ id: searchMisses.id })
        .from(searchMisses)
        .where(
          and(eq(searchMisses.term, term), eq(searchMisses.direction, input.direction)),
        )
        .limit(1);
      missId = fallback?.id;
    }
    if (!missId) return null;

    const searcherId = input.searcherId;
    if (searcherId) {
      // Satu baris per (miss, user). Hindari onConflictDoUpdate - index
      // unik searchers juga bisa hilang di sqld lokal (gejala sama).
      const [existingSearcher] = await this.db
        .select({ id: searchMissSearchers.id })
        .from(searchMissSearchers)
        .where(
          and(
            eq(searchMissSearchers.searchMissId, missId),
            eq(searchMissSearchers.userId, searcherId),
          ),
        )
        .limit(1);
      if (existingSearcher) {
        await this.db
          .update(searchMissSearchers)
          .set({ createdAt: now })
          .where(eq(searchMissSearchers.id, existingSearcher.id));
      } else {
        try {
          await this.db.insert(searchMissSearchers).values({
            searchMissId: missId,
            userId: searcherId,
            createdAt: now,
          });
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
          await this.db
            .update(searchMissSearchers)
            .set({ createdAt: now })
            .where(
              and(
                eq(searchMissSearchers.searchMissId, missId),
                eq(searchMissSearchers.userId, searcherId),
              ),
            );
        }
      }
    }

    // Denorm: miss baru untuk term yang sudah ada di kamus harus fulfilled
    // segera supaya tidak muncul di list publik / hot searched.
    try {
      await syncSearchMissFlagsById(this.db, missId);
    } catch (err) {
      console.error('[search-miss] syncFlags after record gagal (diabaikan):', err);
    }

    return {
      id: missId,
      becameVisible,
    };
  }

  async syncFlags(missId: string): Promise<void> {
    await syncSearchMissFlagsById(this.db, missId);
  }

  async syncFlagsForWord(word: { id: string; lemma: string }): Promise<void> {
    await syncSearchMissFlagsForPublishedWord(this.db, word);
  }

  async recordSearchDay(now: Date = new Date()): Promise<void> {
    const day = searchDayWib(now);
    await this.db
      .insert(searchDaily)
      .values({ day, count: 1 })
      .onConflictDoUpdate({
        target: searchDaily.day,
        set: { count: sql`${searchDaily.count} + 1` },
      });
  }

  async findById(id: string): Promise<SearchMiss | null> {
    const [row] = await this.db
      .select()
      .from(searchMisses)
      .where(and(eq(searchMisses.id, id), isNull(searchMisses.deletedAt)))
      .limit(1);
    if (!row) return null;
    const pending = await this.pendingForMiss(row.id);
    return this.toEntity(row, row.isFulfilled, pending.count, pending.oldestId);
  }

  async findByTermAndDirection(
    term: string,
    direction: SearchMissDirection,
  ): Promise<SearchMiss | null> {
    const normalized = normalizeSearchMissTerm(term);
    if (!normalized) return null;
    const [row] = await this.db
      .select()
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.term, normalized),
          eq(searchMisses.direction, direction),
          isNull(searchMisses.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const pending = await this.pendingForMiss(row.id);
    return this.toEntity(row, row.isFulfilled, pending.count, pending.oldestId);
  }

  private async pendingForMiss(
    missId: string,
  ): Promise<{ count: number; oldestId: string | null }> {
    const [row] = await this.db
      .select({
        pendingCount: pendingCountSql,
        pendingOldestId: pendingOldestIdSql,
      })
      .from(searchMisses)
      .where(eq(searchMisses.id, missId))
      .limit(1);
    return {
      count: Number(row?.pendingCount ?? 0),
      oldestId: row?.pendingOldestId ?? null,
    };
  }

  async list(filter: SearchMissListFilter): Promise<CursorPage<SearchMiss>> {
    const isPublic = filter.scope === 'public';

    // Publik: filter kolom denorm (tanpa EXISTS fulfilment / pending).
    // Admin: filter denorm + SELECT pending* (panel butuh count + oldest id).
    const rows = await this.db
      .select({
        ...getTableColumns(searchMisses),
        pendingCount: isPublic ? sql<number>`0` : pendingCountSql,
        pendingOldestId: isPublic
          ? sql<string | null>`NULL`
          : pendingOldestIdSql,
      })
      .from(searchMisses)
      .where(
        and(
          isNull(searchMisses.deletedAt),
          filter.direction ? eq(searchMisses.direction, filter.direction) : undefined,
          // Beranda (#262): tayang + belum terjawab + belum ada usulan pending.
          isPublic ? eq(searchMisses.isVisible, true) : undefined,
          isPublic ? eq(searchMisses.isFulfilled, false) : undefined,
          isPublic ? eq(searchMisses.hasPendingContribution, false) : undefined,
          // Admin filter status fulfilled (denorm)
          !isPublic && filter.fulfilled === true
            ? eq(searchMisses.isFulfilled, true)
            : undefined,
          !isPublic && filter.fulfilled === false
            ? eq(searchMisses.isFulfilled, false)
            : undefined,
          !isPublic && filter.visible === true ? eq(searchMisses.isVisible, true) : undefined,
          !isPublic && filter.visible === false ? eq(searchMisses.isVisible, false) : undefined,
          // Panel kartu (#88): sembunyikan miss yang sudah di-skip user ini
          // saja - user lain tetap melihatnya.
          !isPublic && filter.skipByUserId
            ? sql`NOT EXISTS (
                SELECT 1 FROM ${userSkips} s
                WHERE s.target_id = ${searchMisses.id}
                  AND s.target_type = 'search_miss'
                  AND s.user_id = ${filter.skipByUserId}
              )`
            : undefined,
          !isPublic && filter.cursor ? lt(searchMisses.id, filter.cursor) : undefined,
        ),
      )
      .orderBy(
        isPublic ? desc(searchMisses.hitCount) : desc(searchMisses.id),
        desc(searchMisses.id),
      )
      .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;

    const items: SearchMiss[] = page.map((r) =>
      this.toEntity(
        r,
        r.isFulfilled,
        Number(r.pendingCount ?? 0),
        r.pendingOldestId ?? null,
      ),
    );

    return {
      items,
      nextCursor: !isPublic && hasMore && items.length > 0 ? items[items.length - 1].id : null,
      hasMore,
    };
  }

  async dismiss(id: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(searchMisses)
      .set({ deletedAt: new Date(), deletedBy: actorId })
      .where(and(eq(searchMisses.id, id), isNull(searchMisses.deletedAt)))
      .returning({ id: searchMisses.id });
    return updated.length > 0;
  }

  async dismissMany(ids: string[], actorId: string): Promise<string[]> {
    if (ids.length === 0) return [];
    const updated = await this.db
      .update(searchMisses)
      .set({ deletedAt: new Date(), deletedBy: actorId })
      .where(and(inArray(searchMisses.id, ids), isNull(searchMisses.deletedAt)))
      .returning({ id: searchMisses.id });
    return updated.map((r) => r.id);
  }

  async update(id: string, patch: SearchMissUpdatePatch): Promise<SearchMiss | null> {
    const set: { term?: string; isVisible?: boolean; updatedAt: Date } = {
      updatedAt: new Date(),
    };
    if (patch.term !== undefined) set.term = patch.term;
    if (patch.isVisible !== undefined) set.isVisible = patch.isVisible;

    let updated: (typeof searchMisses.$inferSelect)[];
    try {
      updated = await this.db
        .update(searchMisses)
        .set(set)
        .where(and(eq(searchMisses.id, id), isNull(searchMisses.deletedAt)))
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError(
          'SEARCH_MISS_TERM_CONFLICT',
          'Term yang dikoreksi sudah dipakai miss lain dengan arah yang sama',
        );
      }
      throw err;
    }

    if (updated.length === 0) return null;
    const row = updated[0];
    const pending = await this.pendingForMiss(row.id);
    return this.toEntity(row, row.isFulfilled, pending.count, pending.oldestId);
  }

private toEntity(
row: typeof searchMisses.$inferSelect,
isFulfilled: boolean,
pendingContributionCount = 0,
pendingContributionId: string | null = null,
): SearchMiss {
    return {
      id: row.id,
      term: row.term,
      direction: row.direction as SearchMissDirection,
      hitCount: row.hitCount,
      lastSearchedAt: row.lastSearchedAt,
      isFulfilled,
      pendingContributionCount,
      pendingContributionId,
      isVisible: row.isVisible,
      createdAt: row.createdAt,
    };
  }
}
