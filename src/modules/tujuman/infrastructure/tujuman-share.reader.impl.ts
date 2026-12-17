import { and, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { activityEvents, users } from '@/shared/database/drizzle/schema';
import { normalizeTujumanShareId } from '../domain/normalize-tujuman-share-id';
import { parseTujumanSharePayload } from '../domain/tujuman-share-payload';
import type {
  TujumanShareDetail,
  TujumanShareReader,
} from '../domain/repositories/tujuman-share.reader';

/** Detail share (#488): satu query JOIN event + aktor. */
export class TujumanShareReaderImpl implements TujumanShareReader {
  constructor(private readonly db: AppDatabase) {}

  async findById(id: string): Promise<TujumanShareDetail | null> {
    // #512: feed beranda kirim `tujuman:<ulid>`; tolak mode daily/practice.
    const eventId = normalizeTujumanShareId(id);
    if (!eventId) return null;
    const [row] = await this.db
      .select({
        id: activityEvents.id,
        payload: activityEvents.payload,
        occurredAt: activityEvents.occurredAt,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(activityEvents)
      .innerJoin(users, eq(users.id, activityEvents.actorId))
      .where(
        and(
          eq(activityEvents.id, eventId),
          eq(activityEvents.kind, 'tujuman_shared'),
          eq(activityEvents.visibility, 'public'),
          isNull(activityEvents.hiddenAt),
          // Akun dihapus = share ikut tak tayang (read-time, event tidak dihapus).
          isNull(users.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const payload = parseTujumanSharePayload(row.payload);
    if (!payload) return null;
    return {
      id: row.id,
      mode: payload.mode,
      copy: payload.copy,
      caption: payload.caption,
      imageUrl: payload.imageUrl,
      occurredAt: row.occurredAt,
      actor: {
        username: row.username,
        displayName: row.displayName || null,
        avatarUrl: row.avatarUrl ?? null,
      },
    };
  }
}
