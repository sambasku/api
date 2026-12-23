import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ensureTestDbReady } from '@/shared/database/drizzle/test-client';
import { truncateAll } from '@/shared/database/drizzle/test-utils';
import { achievements } from '@/shared/database/drizzle/schema';
import { PREVIOUS_ACHIEVEMENT_COPY } from '../../achievement-copy';

// .env.test sudah dimuat test-client di atas sebelum client DB skrip dibuat.
const { updateAchievementCopy } = await import('../../update-achievement-copy');
const { SEED_ACHIEVEMENTS } = await import('../../seed-achievements');
const db = await ensureTestDbReady();
const silent = () => {};

async function snapshot() {
  const rows = await db.select().from(achievements);
  return new Map(rows.map((r) => [r.code, r]));
}

describe('updateAchievementCopy', () => {
  beforeEach(async () => {
    await truncateAll(db);
    await db.insert(achievements).values(
      SEED_ACHIEVEMENTS.map((item) => ({
        code: item.code,
        ...PREVIOUS_ACHIEVEMENT_COPY[item.code]!,
        category: item.category,
        rewardType: item.rewardType,
        badgeUrl: item.badgeUrl,
        criteria: JSON.stringify(item.criteria),
        family: item.family ?? null,
        level: item.level ?? null,
      })),
    );
  });

  it('dry run mencetak rencana tanpa menulis', async () => {
    const before = await snapshot();
    const lines: string[] = [];
    const result = await updateAchievementCopy(db, { apply: false, log: (l) => lines.push(l) });
    expect(result).toMatchObject({ planned: 17, updated: 0 });
    expect(lines.join('\n')).toContain('"Kata Panjang"');
    expect(lines.join('\n')).toContain('"10 Kata"');
    expect(await snapshot()).toEqual(before);
  });

  it('apply hanya mengubah teks, melewati kurasi admin, dan idempotent', async () => {
    await db
      .update(achievements)
      .set({ title: 'Judul Admin' })
      .where(eq(achievements.code, 'bercakap'));
    const before = await snapshot();

    const first = await updateAchievementCopy(db, { apply: true, log: silent });
    expect(first).toMatchObject({ planned: 16, updated: 16, curated: ['bercakap'], missing: [] });

    const after = await snapshot();
    expect(after.get('bercakap')).toEqual(before.get('bercakap'));
    for (const item of SEED_ACHIEVEMENTS.filter((i) => i.code !== 'bercakap')) {
      const old = before.get(item.code)!;
      expect(after.get(item.code)).toEqual({
        ...old,
        title: item.title,
        description: item.description,
        updatedAt: expect.any(Date),
      });
    }

    const second = await updateAchievementCopy(db, { apply: true, log: silent });
    expect(second).toMatchObject({ planned: 0, updated: 0, curated: ['bercakap'] });
    expect(second.upToDate).toHaveLength(16);
  });
});
