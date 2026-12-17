import { and, countDistinct, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { eventComments, eventGoings, events } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { mergeSignals, type TrendingCandidate } from '../../domain/feed-trending-score';
import { CANDIDATE_LIMIT, MS_DAY, type FeedTrendingSource } from '../../domain/feed-trending-source';

/** Acara masuk kandidat bila sedang berlangsung atau mulai dalam jendela ini. */
export const EVENT_WINDOW_DAYS = 14;

/** Boost 1..2: acara berlangsung = 2, makin dekat mulai makin besar. */
export function eventBoost(startsAt: Date, now: Date): number {
  const days = (startsAt.getTime() - now.getTime()) / MS_DAY;
  if (days <= 0) return 2;
  return 1 + Math.max(0, EVENT_WINDOW_DAYS - days) / EVENT_WINDOW_DAYS;
}

/**
 * Acara: tanpa views, sinyal = penulis komentar published + yang "berencana
 * hadir" (`event_goings`). Hanya acara published, tidak dibatalkan, belum
 * lewat, dan mulai <= 14 hari lagi (atau sedang berlangsung).
 */
export class EventTrendingSource implements FeedTrendingSource {
  readonly entityType = 'event';

  constructor(private readonly db: AppDatabase) {}

  async loadCandidates(now: Date): Promise<TrendingCandidate[]> {
    const since = new Date(now.getTime() - 7 * MS_DAY);
    const windowEnd = new Date(now.getTime() + EVENT_WINDOW_DAYS * MS_DAY);
    const upcoming = and(
      eq(events.status, 'published'),
      isNull(events.deletedAt),
      isNull(events.cancelledAt),
      isNotNull(events.startsAt),
      lte(events.startsAt, windowEnd),
      // Kolom timestamp = detik; sql mentah tidak memetakan Date, jadi kirim detik.
      sql`coalesce(${events.endsAt}, ${events.startsAt}) >= ${Math.floor(now.getTime() / 1000)}`,
    );

    const commenters = await this.db
      .select({
        entityId: eventComments.eventId,
        commenters: countDistinct(eventComments.userId).mapWith(Number),
      })
      .from(eventComments)
      .innerJoin(events, eq(events.id, eventComments.eventId))
      .where(
        and(
          eq(eventComments.status, 'published'),
          isNull(eventComments.deletedAt),
          gte(eventComments.createdAt, since),
          or(isNull(events.authorId), ne(eventComments.userId, events.authorId)),
          upcoming,
        ),
      )
      .groupBy(eventComments.eventId)
      .orderBy(desc(countDistinct(eventComments.userId)))
      .limit(CANDIDATE_LIMIT);

    const goers = await this.db
      .select({
        entityId: eventGoings.eventId,
        goers: countDistinct(eventGoings.userId).mapWith(Number),
        startsAt: events.startsAt,
      })
      .from(eventGoings)
      .innerJoin(events, eq(events.id, eventGoings.eventId))
      .where(
        and(
          gte(eventGoings.createdAt, since),
          or(isNull(events.authorId), ne(eventGoings.userId, events.authorId)),
          upcoming,
        ),
      )
      .groupBy(eventGoings.eventId)
      .orderBy(desc(countDistinct(eventGoings.userId)))
      .limit(CANDIDATE_LIMIT);

    const candidates = mergeSignals([], commenters, [], goers);
    // Waktu mulai untuk boost: baris goers sudah membawanya; komentar-saja butuh satu query kecil.
    const starts = new Map(goers.map((g) => [g.entityId, g.startsAt]));
    const missing = candidates.filter((c) => !starts.has(c.entityId)).map((c) => c.entityId);
    if (missing.length > 0) {
      const rows = await this.db
        .select({ id: events.id, startsAt: events.startsAt })
        .from(events)
        .where(and(upcoming, inArray(events.id, missing)));
      for (const r of rows) starts.set(r.id, r.startsAt);
    }
    for (const c of candidates) {
      const s = starts.get(c.entityId);
      c.boost = s ? eventBoost(s, now) : 1;
    }
    return candidates;
  }
}
