import { and, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  auditLogs,
  bugReports,
  comments,
  contributions,
  searchDaily,
  userRoles,
  users,
  verifierApplications,
  votes,
  wordReports,
  words,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { onlineRecentlySince } from '@/modules/auth/infrastructure/touch-last-seen';
import type {
  ActivityDailyPoint,
  AppRoleKey,
  ContributionStatusKey,
  DashboardStats,
  ProblemSourceCounts,
  VerifierApplicationsStats,
  WordStatusKey,
} from '../domain/entities/dashboard-stats.entity';
import type { DashboardRepository } from '../domain/repositories/dashboard.repository';

type StatusRow = { status: string; count: number };
type DayCountRow = { day: string; count: number };
type WordStatusAggRow = { status: string; count: number; verified: number };

function toRecord<T extends string>(keys: readonly T[], rows: StatusRow[]): Record<T, number> {
  const record = Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;
  for (const row of rows) {
    if (row.status in record) record[row.status as T] = row.count;
  }
  return record;
}

const WORD_STATUSES = ['draft', 'pending_review', 'published', 'rejected'] as const;
const CONTRIBUTION_STATUSES = ['pending', 'approved', 'rejected', 'corrected'] as const;
const APP_ROLES = ['root', 'admin', 'editor', 'reviewer', 'contributor'] as const;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000; // Asia/Jakarta, UTC+7 tanpa DST
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_WINDOW_DAYS = 30;

/** Cache isolate Workers: admin refresh tidak full-scan ulang tiap detik (api#142 #8). */
const STATS_CACHE_TTL_MS = 60_000;
let statsCache: { atMs: number; stats: DashboardStats } | null = null;

/** Khusus test - kosongkan cache antar kasus. */
export function clearDashboardStatsCache(): void {
  statsCache = null;
}

/** 'YYYY-MM-DD' di zona WIB - sama dengan WOTD. */
export function wibDateString(now: Date): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** Geser tanggal kalender 'YYYY-MM-DD' (bukan wall-clock zona). */
export function shiftCalendarDate(ymd: string, deltaDays: number): string {
  const utc = new Date(`${ymd}T00:00:00.000Z`);
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return utc.toISOString().slice(0, 10);
}

/** Awal hari WIB sebagai Instant UTC (untuk filter gte created_at). */
export function startOfWibDayUtc(ymd: string): Date {
  return new Date(`${ymd}T00:00:00+07:00`);
}

function toDayMap(rows: DayCountRow[]): Map<string, number> {
  return new Map(rows.map((row) => [row.day, row.count]));
}

/**
 * Selalu 30 titik inklusif (todayWib-29 … todayWib); series kosong = 0.
 * Panjang tetap supaya layout chart admin tidak bergeser.
 */
export function fillDailyActivityLast30Days(
  series: {
    contributions: DayCountRow[];
    votes: DayCountRow[];
    comments: DayCountRow[];
    newUsers: DayCountRow[];
    searches: DayCountRow[];
  },
  todayWib: string,
): ActivityDailyPoint[] {
  const contributions = toDayMap(series.contributions);
  const votesMap = toDayMap(series.votes);
  const commentsMap = toDayMap(series.comments);
  const newUsers = toDayMap(series.newUsers);
  const searches = toDayMap(series.searches);
  const points: ActivityDailyPoint[] = [];
  for (let i = DAILY_WINDOW_DAYS - 1; i >= 0; i -= 1) {
    const date = shiftCalendarDate(todayWib, -i);
    points.push({
      date,
      contributions: contributions.get(date) ?? 0,
      votes: votesMap.get(date) ?? 0,
      comments: commentsMap.get(date) ?? 0,
      newUsers: newUsers.get(date) ?? 0,
      searches: searches.get(date) ?? 0,
    });
  }
  return points;
}

/** Bug: open vs closed (resolved + rejected). */
export function mapBugProblemCounts(rows: StatusRow[]): ProblemSourceCounts {
  let open = 0;
  let closed = 0;
  for (const row of rows) {
    if (row.status === 'open') open += row.count;
    else if (row.status === 'resolved' || row.status === 'rejected') closed += row.count;
  }
  return { open, closed };
}

/** Word report: open vs resolved. */
export function mapWordProblemCounts(rows: StatusRow[]): ProblemSourceCounts {
  let open = 0;
  let closed = 0;
  for (const row of rows) {
    if (row.status === 'open') open += row.count;
    else if (row.status === 'resolved') closed += row.count;
  }
  return { open, closed };
}

/** Verifier application: pending / approved / rejected. */
export function mapVerifierApplicationCounts(rows: StatusRow[]): VerifierApplicationsStats {
  let pending = 0;
  let approved = 0;
  let rejected = 0;
  for (const row of rows) {
    if (row.status === 'pending') pending += row.count;
    else if (row.status === 'approved') approved += row.count;
    else if (row.status === 'rejected') rejected += row.count;
  }
  return { pending, approved, rejected };
}

/**
 * Agregasi dashboard admin (api#142 #8).
 * - Satu `db.batch` (bukan Promise.all 16 execute) = 1 subrequest Hrana.
 * - Words/users: 1 scan dengan agregat bersyarat (bukan 2–3 COUNT terpisah).
 * - TTL 60s per isolate - admin boleh angka ~1 menit basi.
 */
export class DashboardRepositoryImpl implements DashboardRepository {
  constructor(private readonly db: AppDatabase) {}

  async getStats(now: Date = new Date()): Promise<DashboardStats> {
    const nowMs = now.getTime();
    if (statsCache && nowMs - statsCache.atMs < STATS_CACHE_TTL_MS) {
      return statsCache.stats;
    }
    const stats = await this.computeStats(now);
    statsCache = { atMs: nowMs, stats };
    return stats;
  }

  private async computeStats(now: Date): Promise<DashboardStats> {
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS);
    const todayWib = wibDateString(now);
    const windowStartYmd = shiftCalendarDate(todayWib, -(DAILY_WINDOW_DAYS - 1));
    const windowStart = startOfWibDayUtc(windowStartYmd);
    const onlineSince = onlineRecentlySince(now);

    // created_at disimpan detik unix (drizzle mode: 'timestamp') → unixepoch + WIB
    const contributionDayExpr = sql<string>`strftime('%Y-%m-%d', ${contributions.createdAt}, 'unixepoch', '+7 hours')`;
    const voteDayExpr = sql<string>`strftime('%Y-%m-%d', ${votes.createdAt}, 'unixepoch', '+7 hours')`;
    const commentDayExpr = sql<string>`strftime('%Y-%m-%d', ${comments.createdAt}, 'unixepoch', '+7 hours')`;
    const userDayExpr = sql<string>`strftime('%Y-%m-%d', ${users.createdAt}, 'unixepoch', '+7 hours')`;

    const wordByStatusQ = this.db
      .select({
        status: words.status,
        count: sql<number>`count(*)`.mapWith(Number),
        verified: sql<number>`sum(case when ${words.isVerified} = 1 then 1 else 0 end)`.mapWith(
          Number,
        ),
      })
      .from(words)
      .where(isNull(words.deletedAt))
      .groupBy(words.status);

    const wordDeletedQ = this.db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(words)
      .where(isNotNull(words.deletedAt));

    const contributionByStatusQ = this.db
      .select({ status: contributions.status, count: sql<number>`count(*)`.mapWith(Number) })
      .from(contributions)
      .where(isNull(contributions.deletedAt))
      .groupBy(contributions.status);

    const contributionDailyQ = this.db
      .select({
        day: contributionDayExpr,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(contributions)
      .where(and(isNull(contributions.deletedAt), gte(contributions.createdAt, windowStart)))
      .groupBy(contributionDayExpr);

    const voteDailyQ = this.db
      .select({
        day: voteDayExpr,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(votes)
      .where(gte(votes.createdAt, windowStart))
      .groupBy(voteDayExpr);

    const commentDailyQ = this.db
      .select({
        day: commentDayExpr,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(comments)
      .where(and(isNull(comments.deletedAt), gte(comments.createdAt, windowStart)))
      .groupBy(commentDayExpr);

    const newUserDailyQ = this.db
      .select({
        day: userDayExpr,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(users)
      .where(and(isNull(users.deletedAt), gte(users.createdAt, windowStart)))
      .groupBy(userDayExpr);

    const userByRoleQ = this.db
      .select({
        status: userRoles.role,
        count: sql<number>`count(DISTINCT ${users.id})`.mapWith(Number),
      })
      .from(userRoles)
      .innerJoin(users, eq(users.id, userRoles.userId))
      .where(and(isNull(users.deletedAt), eq(users.isActive, true)))
      .groupBy(userRoles.role);

    // Satu scan users aktif: active + onlineRecently.
    const usersPresenceQ = this.db
      .select({
        active: sql<number>`count(*)`.mapWith(Number),
        onlineRecently: sql<number>`sum(case when ${users.lastSeenAt} >= ${onlineSince} then 1 else 0 end)`.mapWith(
          Number,
        ),
      })
      .from(users)
      .where(and(isNull(users.deletedAt), eq(users.isActive, true)));

    const auditLast7DaysQ = this.db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(auditLogs)
      .where(gte(auditLogs.createdAt, sevenDaysAgo));

    const bugByStatusQ = this.db
      .select({ status: bugReports.status, count: sql<number>`count(*)`.mapWith(Number) })
      .from(bugReports)
      .where(isNull(bugReports.deletedAt))
      .groupBy(bugReports.status);

    const wordReportByStatusQ = this.db
      .select({ status: wordReports.status, count: sql<number>`count(*)`.mapWith(Number) })
      .from(wordReports)
      .groupBy(wordReports.status);

    const verifierAppByStatusQ = this.db
      .select({
        status: verifierApplications.status,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(verifierApplications)
      .groupBy(verifierApplications.status);

    const searchDailyQ = this.db
      .select({ day: searchDaily.day, count: searchDaily.count })
      .from(searchDaily)
      .where(gte(searchDaily.day, windowStartYmd));

    // 1 Hrana request untuk semua agregat (api#142 #8 / #103).
    const [
      wordByStatus,
      wordDeleted,
      contributionByStatus,
      contributionDailyRows,
      voteDailyRows,
      commentDailyRows,
      newUserDailyRows,
      userByRole,
      usersPresence,
      auditLast7Days,
      bugByStatus,
      wordReportByStatus,
      verifierAppByStatus,
      searchDailyRows,
    ] = (await this.db.batch([
      wordByStatusQ,
      wordDeletedQ,
      contributionByStatusQ,
      contributionDailyQ,
      voteDailyQ,
      commentDailyQ,
      newUserDailyQ,
      userByRoleQ,
      usersPresenceQ,
      auditLast7DaysQ,
      bugByStatusQ,
      wordReportByStatusQ,
      verifierAppByStatusQ,
      searchDailyQ,
    ] as never)) as unknown as [
      WordStatusAggRow[],
      { count: number }[],
      StatusRow[],
      DayCountRow[],
      DayCountRow[],
      DayCountRow[],
      DayCountRow[],
      StatusRow[],
      { active: number; onlineRecently: number }[],
      { count: number }[],
      StatusRow[],
      StatusRow[],
      StatusRow[],
      DayCountRow[],
    ];

    const wordCounts = toRecord(
      WORD_STATUSES,
      wordByStatus.map((r) => ({ status: r.status, count: r.count })),
    );
    const wordVerified = wordByStatus.reduce((acc, r) => acc + (r.verified ?? 0), 0);
    const contributionCounts = toRecord(CONTRIBUTION_STATUSES, contributionByStatus);
    const roleCounts = toRecord(APP_ROLES, userByRole);
    const bugCounts = mapBugProblemCounts(bugByStatus);
    const wordReportCounts = mapWordProblemCounts(wordReportByStatus);
    const verifierAppCounts = mapVerifierApplicationCounts(verifierAppByStatus);
    const presence = usersPresence[0] ?? { active: 0, onlineRecently: 0 };

    return {
      words: {
        total: totalOf(wordCounts),
        verified: wordVerified,
        deleted: countOf(wordDeleted),
        byStatus: wordCounts as Record<WordStatusKey, number>,
      },
      contributions: {
        total: totalOf(contributionCounts),
        byStatus: contributionCounts as Record<ContributionStatusKey, number>,
      },
      users: {
        active: presence.active ?? 0,
        onlineRecently: presence.onlineRecently ?? 0,
        byRole: roleCounts as Record<AppRoleKey, number>,
      },
      activity: {
        auditLogsLast7Days: countOf(auditLast7Days),
        dailyLast30Days: fillDailyActivityLast30Days(
          {
            contributions: contributionDailyRows,
            votes: voteDailyRows,
            comments: commentDailyRows,
            newUsers: newUserDailyRows,
            searches: searchDailyRows,
          },
          todayWib,
        ),
      },
      problems: {
        open: bugCounts.open + wordReportCounts.open,
        closed: bugCounts.closed + wordReportCounts.closed,
        bySource: {
          bugReports: bugCounts,
          wordReports: wordReportCounts,
        },
      },
      verifierApplications: verifierAppCounts,
    };
  }
}

function totalOf(record: Record<string, number>): number {
  return Object.values(record).reduce((acc, value) => acc + value, 0);
}

function countOf(rows: { count: number }[]): number {
  const [row] = rows;
  return row?.count ?? 0;
}
