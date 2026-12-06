import { eq } from 'drizzle-orm';
import { waGroupNotifyCooldowns } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';

export interface WaGroupNotifyCooldownStore {
  get(dedupeKey: string): Promise<Date | null>;
  touch(dedupeKey: string, at?: Date): Promise<void>;
}

export class WaGroupNotifyCooldownRepository implements WaGroupNotifyCooldownStore {
  constructor(private readonly db: AppDatabase) {}

  async get(dedupeKey: string): Promise<Date | null> {
    const key = dedupeKey.trim();
    if (!key) return null;
    const [row] = await this.db
      .select()
      .from(waGroupNotifyCooldowns)
      .where(eq(waGroupNotifyCooldowns.dedupeKey, key))
      .limit(1);
    return row?.lastSentAt ?? null;
  }

  async touch(dedupeKey: string, at: Date = new Date()): Promise<void> {
    const key = dedupeKey.trim();
    if (!key) return;
    await this.db
      .insert(waGroupNotifyCooldowns)
      .values({ dedupeKey: key, lastSentAt: at })
      .onConflictDoUpdate({
        target: waGroupNotifyCooldowns.dedupeKey,
        set: { lastSentAt: at },
      });
  }
}
