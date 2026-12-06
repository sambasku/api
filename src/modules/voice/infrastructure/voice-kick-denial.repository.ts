import { and, eq, gt } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { voiceKickDenials } from '@/shared/database/drizzle/schema';

/** TTL deny remint setelah kick. */
export const VOICE_KICK_DENY_TTL_MS = 15 * 60 * 1000;

export class VoiceKickDenialRepository {
  constructor(private readonly db: AppDatabase) {}

  async upsertDenial(
    userId: string,
    kickedBy: string,
    now: Date = new Date(),
  ): Promise<{ deniedUntil: Date }> {
    const deniedUntil = new Date(now.getTime() + VOICE_KICK_DENY_TTL_MS);
    await this.db
      .insert(voiceKickDenials)
      .values({
        userId,
        deniedUntil,
        kickedBy,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: voiceKickDenials.userId,
        set: {
          deniedUntil,
          kickedBy,
          createdAt: now,
        },
      });
    return { deniedUntil };
  }

  async isDenied(userId: string, now: Date = new Date()): Promise<boolean> {
    if (!userId) return false;
    const [row] = await this.db
      .select({ userId: voiceKickDenials.userId })
      .from(voiceKickDenials)
      .where(
        and(
          eq(voiceKickDenials.userId, userId),
          gt(voiceKickDenials.deniedUntil, now),
        ),
      )
      .limit(1);
    return !!row;
  }
}
