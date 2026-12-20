import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import {
  comments,
  contributions,
  hotViewedSlots,
  meanings,
  searchMisses,
  votes,
  wordViewDayTotals,
  words,
} from '@/shared/database/drizzle/schema';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import type {
  HotCheckItem,
  HotCommentedItem,
  HotProposedItem,
  HotSearchedItem,
  HotTopicTabMeta,
  HotTopicsResult,
  HotVerifiedItem,
  HotViewedItem,
} from '../domain/hot-topic.entity';
import type { HotTopicsRepository } from '../domain/hot-topics.repository';

const MS_DAY = 24 * 60 * 60 * 1000;
/** Jumlah hari kalender WIB untuk backfill views saat window_days=1. */
const VIEW_BACKFILL_DAYS = 7;
const MAX_WINDOW_DAYS = 30;

function clampWindowDays(windowDays: number): number {
  return Math.min(Math.max(1, windowDays), MAX_WINDOW_DAYS);
}

/** Wall-clock utama (in_window) per tab timestamp. */
function windowStartFrom(windowDays: number, nowMs: number): Date {
  return new Date(nowMs - clampWindowDays(windowDays) * MS_DAY);
}

/**
 * Pool kandidat SQL: 24j pakai backfill 7h; jendela >=7h = hanya dalam window (maks 30h).
 */
function backfillStartFrom(windowDays: number, nowMs: number): Date {
  const days = clampWindowDays(windowDays);
  if (days >= 7) {
    return windowStartFrom(days, nowMs);
  }
  return new Date(nowMs - Math.min(7, MAX_WINDOW_DAYS) * MS_DAY);
}

/** Sembunyikan lemma berlabel seksual / diskriminatif / kasar / tabu. */
function withoutExcludedUsageLabels() {
  return feedExcludedUsageLabelClauses();
}

function tabMeta(inWindow: number, total: number, windowDays: number): HotTopicTabMeta {
  const backfilled = Math.max(0, total - inWindow);
  return {
    inWindow,
    backfilled,
    backfillUsed: backfilled > 0,
    windowDays,
  };
}

export class HotTopicsRepositoryImpl implements HotTopicsRepository {
  constructor(private readonly db: AppDatabase) {}

  async listAllTabs(
    limit: number,
    windowDays = 1,
    nowDate?: Date,
  ): Promise<HotTopicsResult> {
    const window = clampWindowDays(windowDays);
    const now = nowDate ? nowDate.getTime() : Date.now();
    const windowStart = windowStartFrom(window, now);
    const backfillStart = backfillStartFrom(window, now);

    const [searched, proposed, viewed, check, verified, commented] = await Promise.all([
      this.listSearched(limit, windowStart, backfillStart, window),
      this.listProposed(limit, windowStart, backfillStart, window),
      this.listViewed(limit, now, window, true),
      this.listCheck(limit, windowStart, backfillStart, window),
      this.listVerified(limit, windowStart, backfillStart, window),
      this.listCommented(limit, windowStart, backfillStart, window),
    ]);

    return { searched, proposed, viewed, check, verified, commented };
  }

  async listActiveViewedCandidates(
    limit: number,
    nowDate?: Date,
  ): Promise<{ items: HotViewedItem[]; meta: HotTopicTabMeta }> {
    const now = nowDate ? nowDate.getTime() : Date.now();
    return this.listViewed(limit, now, 1, false);
  }

  async pruneExpiredViewedSlots(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(hotViewedSlots)
      .where(lte(hotViewedSlots.cooldownUntil, now))
      .returning({ wordId: hotViewedSlots.wordId });
    return deleted.length;
  }

  async recordViewedSlotEntries(
    wordIds: string[],
    opts: { enteredAt: Date; expiresAt: Date; cooldownUntil: Date },
  ): Promise<number> {
    if (wordIds.length === 0) return 0;
    const uniqueIds = [...new Set(wordIds)];
    const inserted = await this.db
      .insert(hotViewedSlots)
      .values(
        uniqueIds.map((wordId) => ({
          wordId,
          enteredAt: opts.enteredAt,
          expiresAt: opts.expiresAt,
          cooldownUntil: opts.cooldownUntil,
          updatedAt: opts.enteredAt,
        })),
      )
      .onConflictDoNothing({ target: hotViewedSlots.wordId })
      .returning({ wordId: hotViewedSlots.wordId });
    return inserted.length;
  }

  private async listSearched(
    limit: number,
    windowStart: Date,
    backfillStart: Date,
    windowDays: number,
  ): Promise<{ items: HotSearchedItem[]; meta: HotTopicTabMeta }> {
    // Ambil kandidat 7 hari; potong window dulu lalu backfill tanpa duplikat.
    const rows = await this.db
      .select({
        id: searchMisses.id,
        term: searchMisses.term,
        direction: searchMisses.direction,
        hitCount: searchMisses.hitCount,
        lastSearchedAt: searchMisses.lastSearchedAt,
      })
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.isVisible, true),
          isNull(searchMisses.deletedAt),
          gte(searchMisses.lastSearchedAt, backfillStart),
          eq(searchMisses.isFulfilled, false),
          eq(searchMisses.hasPendingContribution, false),
        ),
      )
      .orderBy(desc(searchMisses.lastSearchedAt), desc(searchMisses.hitCount))
      .limit(limit * 3);

    const windowItems: HotSearchedItem[] = [];
    const backfillItems: HotSearchedItem[] = [];
    for (const r of rows) {
      const last = r.lastSearchedAt;
      const inWindow = last.getTime() >= windowStart.getTime();
      const item: HotSearchedItem = {
        kind: 'search_miss',
        id: r.id,
        term: r.term,
        direction: r.direction === 'translation' ? 'translation' : 'lemma',
        hitCount: r.hitCount,
        lastSearchedAt: last,
        inWindow,
      };
      if (inWindow) windowItems.push(item);
      else backfillItems.push(item);
    }

    // Pool oversized: use case saring blocklist lalu potong ke `limit`.
    const items = [...windowItems, ...backfillItems];
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, windowDays) };
  }

  private async listProposed(
    limit: number,
    windowStart: Date,
    backfillStart: Date,
    windowDays: number,
  ): Promise<{ items: HotProposedItem[]; meta: HotTopicTabMeta }> {
    const rows = await this.db
      .select({
        id: contributions.id,
        wordId: contributions.entityId,
        lemma: words.lemma,
        createdAt: contributions.createdAt,
      })
      .from(contributions)
      .innerJoin(words, eq(words.id, contributions.entityId))
      .where(
        and(
          eq(contributions.entityType, 'word'),
          eq(contributions.status, 'pending'),
          // Hanya kata yang sudah tayang (published, boleh belum verified).
          // Usulan tamu sekarang published + unverified - ikut tab Usulan.
          eq(words.status, 'published'),
          isNull(contributions.deletedAt),
          isNull(words.deletedAt),
          gte(contributions.createdAt, backfillStart),
          ...withoutExcludedUsageLabels(),
        ),
      )
      .orderBy(desc(contributions.createdAt), desc(contributions.id))
      .limit(limit * 3);

    const windowItems: HotProposedItem[] = [];
    const backfillItems: HotProposedItem[] = [];
    for (const r of rows) {
      const created = r.createdAt;
      const inWindow = created.getTime() >= windowStart.getTime();
      const item: HotProposedItem = {
        kind: 'contribution',
        id: r.id,
        wordId: r.wordId,
        lemma: r.lemma,
        createdAt: created,
        inWindow,
      };
      if (inWindow) windowItems.push(item);
      else backfillItems.push(item);
    }

    // Pool oversized: use case saring blocklist lalu potong ke `limit`.
    const items = [...windowItems, ...backfillItems];
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, windowDays) };
  }

  /**
   * Top lemma by unique viewers.
   * Jendela ~24 jam: **hari WIB ini + kemarin** (data harian, bukan rolling
   * wall-clock). Kalau slot kurang dari limit, isi sisa dari agregat 7 hari
   * kalender WIB (tanpa duplikat).
   *
   * Baca dari `word_view_day_totals` (rollup per word+day), bukan scan tiap
   * baris `word_views` viewer_key - api#142 high-read ~22k di sqld.
   *
   * #372: LEFT JOIN `hot_viewed_slots` - kata yang sudah melewati masa tayang
   * 24 jam (`now >= expires_at`) dan masih dalam masa cooldown (`now < cooldown_until`)
   * diturunkan ke bucket fallback (hanya dipakai jika kandidat non-cooldown < limit).
   */
  private async listViewed(
    limit: number,
    nowMs: number,
    windowDays: number,
    includeCooldownFallback: boolean,
  ): Promise<{ items: HotViewedItem[]; meta: HotTopicTabMeta }> {
    const window = clampWindowDays(windowDays);
    const today = searchDayWib(new Date(nowMs));
    const yesterday = searchDayWib(new Date(nowMs - MS_DAY));
    const aggregateDays = window <= 1 ? VIEW_BACKFILL_DAYS : window;
    const from = searchDayWib(new Date(nowMs - (aggregateDays - 1) * MS_DAY));
    const nowSec = Math.floor(nowMs / 1000);
    const windowViewsExpr =
      window <= 1
        ? sql<number>`coalesce(sum(case when ${wordViewDayTotals.day} in (${today}, ${yesterday}) then ${wordViewDayTotals.viewers} else 0 end), 0)`.mapWith(
            Number,
          )
        : sql<number>`coalesce(sum(${wordViewDayTotals.viewers}), 0)`.mapWith(Number);
    const viewsExpr = sql<number>`coalesce(sum(${wordViewDayTotals.viewers}), 0)`.mapWith(Number);
    const lastDayExpr = sql<string>`max(${wordViewDayTotals.day})`;
    const isCooldownExpr = sql<number>`case when ${hotViewedSlots.wordId} is not null and ${nowSec} >= ${hotViewedSlots.expiresAt} and ${nowSec} < ${hotViewedSlots.cooldownUntil} then 1 else 0 end`.mapWith(
      Number,
    );

    const rows = await this.db
      .select({
        wordId: wordViewDayTotals.wordId,
        lemma: words.lemma,
        windowViews: windowViewsExpr,
        views: viewsExpr,
        lastViewedDay: lastDayExpr,
        isCooldown: isCooldownExpr,
      })
      .from(wordViewDayTotals)
      .innerJoin(words, eq(words.id, wordViewDayTotals.wordId))
      .leftJoin(hotViewedSlots, eq(hotViewedSlots.wordId, wordViewDayTotals.wordId))
      .where(
        and(
          gte(wordViewDayTotals.day, from),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          ...withoutExcludedUsageLabels(),
        ),
      )
      .groupBy(
        wordViewDayTotals.wordId,
        words.lemma,
        hotViewedSlots.wordId,
        hotViewedSlots.expiresAt,
        hotViewedSlots.cooldownUntil,
      )
      .orderBy(
        sql`${isCooldownExpr} asc`,
        sql`${windowViewsExpr} desc`,
        sql`${viewsExpr} desc`,
        words.lemma,
      )
      .limit(limit * 3);

    const windowItems: HotViewedItem[] = [];
    const backfillItems: HotViewedItem[] = [];
    const cooldownFallbackItems: HotViewedItem[] = [];
    for (const r of rows) {
      const inWindow = r.windowViews > 0;
      const item: HotViewedItem = {
        kind: 'word_view',
        wordId: r.wordId,
        lemma: r.lemma,
        // Window: total hari ini+kemarin; backfill: total 7 hari.
        viewCount: inWindow ? r.windowViews : r.views,
        lastViewedDay: r.lastViewedDay,
        inWindow,
      };
      if (r.isCooldown === 1) {
        if (includeCooldownFallback) cooldownFallbackItems.push(item);
      } else if (inWindow) {
        windowItems.push(item);
      } else {
        backfillItems.push(item);
      }
    }

    // Pool oversized: use case saring blocklist lalu potong ke `limit`.
    const items = [...windowItems, ...backfillItems, ...cooldownFallbackItems];
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, window) };
  }

  /**
   * Chip Cek: makna published dengan downvote aktif (votes.value = -1).
   * Jendela 24 jam wall-clock + backfill 7 hari (tanpa duplikat).
   * Kolom votes.*At = unix detik (drizzle mode timestamp).
   */
  private async listCheck(
    limit: number,
    windowStart: Date,
    backfillStart: Date,
    windowDays: number,
  ): Promise<{ items: HotCheckItem[]; meta: HotTopicTabMeta }> {
    const downExpr = sql<number>`count(*)`.mapWith(Number);
    const lastDownSecExpr = sql<number>`max(coalesce(${votes.updatedAt}, ${votes.createdAt}))`.mapWith(
      Number,
    );
    const backfillSec = Math.floor(backfillStart.getTime() / 1000);

    const rows = await this.db
      .select({
        meaningId: votes.entityId,
        wordId: meanings.wordId,
        lemma: words.lemma,
        definition: meanings.definition,
        downvotes: downExpr,
        lastDownSec: lastDownSecExpr,
      })
      .from(votes)
      .innerJoin(meanings, eq(meanings.id, votes.entityId))
      .innerJoin(words, eq(words.id, meanings.wordId))
      .where(
        and(
          eq(votes.entityType, 'meaning'),
          eq(votes.value, -1),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          ...withoutExcludedUsageLabels(),
        ),
      )
      .groupBy(
        votes.entityId,
        meanings.wordId,
        words.lemma,
        meanings.definition,
      )
      .having(sql`${lastDownSecExpr} >= ${backfillSec}`)
      .orderBy(sql`${lastDownSecExpr} desc`, sql`${downExpr} desc`)
      .limit(limit * 3);

    const windowItems: HotCheckItem[] = [];
    const backfillItems: HotCheckItem[] = [];
    for (const r of rows) {
      const last = new Date(r.lastDownSec * 1000);
      const inWindow = last.getTime() >= windowStart.getTime();
      const item: HotCheckItem = {
        kind: 'meaning_downvote',
        meaningId: r.meaningId,
        wordId: r.wordId,
        lemma: r.lemma,
        definitionPreview: r.definition?.trim()
          ? r.definition.trim().slice(0, 120)
          : null,
        downvotes: r.downvotes,
        lastDownvotedAt: last,
        inWindow,
      };
      if (inWindow) windowItems.push(item);
      else backfillItems.push(item);
    }

    const items = [...windowItems, ...backfillItems];
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, windowDays) };
  }

  /**
   * Chip Verif: lemma published yang baru diverifikasi.
   * Satu query, tanpa filter jendela keras (urut verified_at DESC, id DESC);
   * `inWindow` = verified dalam 24 jam terakhir.
   */
  private async listVerified(
    limit: number,
    windowStart: Date,
    backfillStart: Date,
    windowDays: number,
  ): Promise<{ items: HotVerifiedItem[]; meta: HotTopicTabMeta }> {
    const rows = await this.db
      .select({
        wordId: words.id,
        lemma: words.lemma,
        verifiedAt: words.verifiedAt,
      })
      .from(words)
      .where(
        and(
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          isNotNull(words.verifiedAt),
          gte(words.verifiedAt, backfillStart),
          ...withoutExcludedUsageLabels(),
        ),
      )
      .orderBy(desc(words.verifiedAt), desc(words.id))
      .limit(limit * 3);

    // Pool oversized: use case saring blocklist lalu potong ke `limit`.
    const items: HotVerifiedItem[] = [];
    for (const r of rows) {
      if (!r.verifiedAt) continue;
      items.push({
        kind: 'word_verified',
        wordId: r.wordId,
        lemma: r.lemma,
        verifiedAt: r.verifiedAt,
        inWindow: r.verifiedAt.getTime() >= windowStart.getTime(),
      });
    }
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, windowDays) };
  }

  /**
   * Chip Komen: lemma dengan komentar published terbaru.
   * Satu agregat di `comments` (JOIN words), kandidat 7 hari terakhir;
   * `commentCount` = jumlah komentar published dalam 7 hari itu,
   * `lastCommentedAt` = max(created_at). `inWindow` = komentar terakhir
   * dalam 24 jam. Kolom comments.created_at = unix detik.
   */
  private async listCommented(
    limit: number,
    windowStart: Date,
    backfillStart: Date,
    windowDays: number,
  ): Promise<{ items: HotCommentedItem[]; meta: HotTopicTabMeta }> {
    const countExpr = sql<number>`count(*)`.mapWith(Number);
    const lastSecExpr = sql<number>`max(${comments.createdAt})`.mapWith(Number);

    const rows = await this.db
      .select({
        wordId: comments.wordId,
        lemma: words.lemma,
        commentCount: countExpr,
        lastSec: lastSecExpr,
      })
      .from(comments)
      .innerJoin(words, eq(words.id, comments.wordId))
      .where(
        and(
          eq(comments.status, 'published'),
          isNull(comments.deletedAt),
          gte(comments.createdAt, backfillStart),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          ...withoutExcludedUsageLabels(),
        ),
      )
      .groupBy(comments.wordId, words.lemma)
      .orderBy(sql`${lastSecExpr} desc`, sql`${countExpr} desc`)
      .limit(limit * 3);

    // Pool oversized: use case saring blocklist lalu potong ke `limit`.
    const items: HotCommentedItem[] = rows.map((r) => {
      const last = new Date(r.lastSec * 1000);
      return {
        kind: 'word_commented',
        wordId: r.wordId,
        lemma: r.lemma,
        commentCount: r.commentCount,
        lastCommentedAt: last,
        inWindow: last.getTime() >= windowStart.getTime(),
      };
    });
    const inWindowCount = items.filter((i) => i.inWindow).length;
    return { items, meta: tabMeta(inWindowCount, items.length, windowDays) };
  }
}
