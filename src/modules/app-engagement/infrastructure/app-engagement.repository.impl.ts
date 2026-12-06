import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { appSessions, users } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import type { AppEngagementRepository } from '../domain/repositories/app-engagement.repository';
import type {
  AppSessionInput,
  DailyEngagementPoint,
  EngagementStats,
  PeakHourRow,
  TopUserRow,
  TopUserSort,
} from '../domain/entities/app-engagement.entity';
import {
  lastNDaysWib,
  wibDateString,
  wibHour,
  windowStartFromDays,
} from '../domain/wib';

export class AppEngagementRepositoryImpl implements AppEngagementRepository {
  constructor(private readonly db: AppDatabase) {}

  async insertSession(id: string, input: AppSessionInput): Promise<void> {
    await this.db.insert(appSessions).values({
      id,
      userId: input.userId,
      deviceId: input.deviceId,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationSec: input.durationSec,
      platform: input.platform,
      appVersion: input.appVersion,
      appFlavor: input.appFlavor,
      dateWib: wibDateString(input.startedAt),
    });
  }

  async getStats(days: number, now = new Date()): Promise<EngagementStats> {
    const todayWib = wibDateString(now);
    const start = windowStartFromDays(todayWib, days);

    const dayRows = await this.db
      .select({
        date_wib: appSessions.dateWib,
        sessions: sql<number>`count(*)`,
        total_duration: sql<number>`coalesce(sum(${appSessions.durationSec}), 0)`,
        dau: sql<number>`count(distinct coalesce(${appSessions.userId}, 'g:' || ${appSessions.deviceId}))`,
      })
      .from(appSessions)
      .where(gte(appSessions.startedAt, start))
      .groupBy(appSessions.dateWib);

    const byDay = new Map(dayRows.map((r) => [r.date_wib, r]));
    const daily: DailyEngagementPoint[] = lastNDaysWib(todayWib, days).map((date) => {
      const row = byDay.get(date);
      const sessions = row?.sessions ?? 0;
      const total = row?.total_duration ?? 0;
      return {
        date_wib: date,
        dau: row?.dau ?? 0,
        sessions,
        total_duration_sec: total,
        avg_session_duration_sec: sessions > 0 ? Math.round(total / sessions) : 0,
      };
    });

    const totalSessions = daily.reduce((a, d) => a + d.sessions, 0);
    const totalDuration = daily.reduce((a, d) => a + d.total_duration_sec, 0);
    const avgDau =
      daily.length > 0
        ? Math.round(daily.reduce((a, d) => a + d.dau, 0) / daily.length)
        : 0;

    const [loginShareRow] = await this.db
      .select({
        total: sql<number>`count(*)`,
        login: sql<number>`sum(case when ${appSessions.userId} is not null then 1 else 0 end)`,
      })
      .from(appSessions)
      .where(gte(appSessions.startedAt, start));

    const total = loginShareRow?.total ?? 0;
    const loginSessions = Number(loginShareRow?.login ?? 0);

    const peaks = await this.peakHours(start, now);
    const retention = await this.retentionRates(start, now);

    return {
      days,
      daily,
      summary: {
        avg_dau: avgDau,
        total_sessions: totalSessions,
        avg_session_duration_sec:
          totalSessions > 0 ? Math.round(totalDuration / totalSessions) : 0,
        login_session_share: total > 0 ? loginSessions / total : 0,
      },
      retention,
      peaks,
    };
  }

  async getTopUsers(params: {
    start: Date;
    end: Date;
    limit: number;
    sort: TopUserSort;
  }): Promise<TopUserRow[]> {
    const orderCol =
      params.sort === 'active_days'
        ? sql`active_days`
        : params.sort === 'total_duration_sec'
          ? sql`total_duration_sec`
          : sql`session_count`;

    const rows = await this.db
      .select({
        user_id: appSessions.userId,
        username: users.username,
        display_name: users.displayName,
        session_count: sql<number>`count(*)`.as('session_count'),
        active_days: sql<number>`count(distinct ${appSessions.dateWib})`.as('active_days'),
        total_duration_sec: sql<number>`coalesce(sum(${appSessions.durationSec}), 0)`.as(
          'total_duration_sec',
        ),
      })
      .from(appSessions)
      .innerJoin(users, eq(appSessions.userId, users.id))
      .where(
        and(
          isNotNull(appSessions.userId),
          gte(appSessions.startedAt, params.start),
          lte(appSessions.startedAt, params.end),
          isNull(users.deletedAt),
          eq(users.isActive, true),
        ),
      )
      .groupBy(appSessions.userId, users.username, users.displayName)
      .orderBy(desc(orderCol))
      .limit(params.limit);

    return rows
      .filter((r) => r.user_id)
      .map((r) => {
        const sessionCount = r.session_count;
        const totalDur = Number(r.total_duration_sec ?? 0);
        return {
          user_id: r.user_id!,
          username: r.username,
          display_name: r.display_name,
          session_count: sessionCount,
          active_days: Number(r.active_days ?? 0),
          total_duration_sec: totalDur,
          avg_session_duration_sec:
            sessionCount > 0 ? Math.round(totalDur / sessionCount) : 0,
        };
      });
  }

  private async peakHours(start: Date, end: Date): Promise<PeakHourRow[]> {
    const rows = await this.db
      .select({
        startedAt: appSessions.startedAt,
      })
      .from(appSessions)
      .where(and(gte(appSessions.startedAt, start), lte(appSessions.startedAt, end)));

    const buckets = new Array<number>(24).fill(0);
    for (const row of rows) {
      buckets[wibHour(row.startedAt)] += 1;
    }
    return buckets.map((sessions, hour_wib) => ({ hour_wib, sessions }));
  }

  /** Perkiraan retensi: % hari aktif berturut yang punya sesi di hari+offset. */
  private async retentionRates(
    start: Date,
    now: Date,
  ): Promise<{ d1: number; d7: number; d30: number }> {
    const rows = await this.db
      .select({
        actor: sql<string>`coalesce(${appSessions.userId}, 'g:' || ${appSessions.deviceId})`,
        date_wib: appSessions.dateWib,
      })
      .from(appSessions)
      .where(and(gte(appSessions.startedAt, start), lte(appSessions.startedAt, now)));

    const daysByActor = new Map<string, Set<string>>();
    for (const row of rows) {
      const set = daysByActor.get(row.actor) ?? new Set<string>();
      set.add(row.date_wib);
      daysByActor.set(row.actor, set);
    }

  const rate = (offset: number): number => {
      let eligible = 0;
      let retained = 0;
      for (const days of daysByActor.values()) {
        for (const d of days) {
          const next = shiftNext(d, offset);
          eligible += 1;
          if (days.has(next)) retained += 1;
        }
      }
      return eligible > 0 ? retained / eligible : 0;
    };

    return { d1: rate(1), d7: rate(7), d30: rate(30) };
  }
}

function shiftNext(ymd: string, delta: number): string {
  const utc = new Date(`${ymd}T00:00:00.000Z`);
  utc.setUTCDate(utc.getUTCDate() + delta);
  return utc.toISOString().slice(0, 10);
}