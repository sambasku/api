import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import {
  syncSearchMissFlagsById,
  syncSearchMissFlagsByTerm,
} from '../../infrastructure/sync-search-miss-flags';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const langId = '01SMF_LANG000000000000001';
const userId = '01SMF_USER000000000000001';
const missId = '01SMF_MISS000000000000001';
const wordId = '01SMF_WORD000000000000001';
const contribId = '01SMF_CONTR0000000000001';

describe.skipIf(!hasTestDb)('syncSearchMissFlags', () => {
  beforeEach(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    await db.insert(schema.languages).values({
      id: langId,
      code: 'smb',
      name: 'Sambas',
    });
    await db.insert(schema.users).values({
      id: userId,
      username: 'smf_user',
      displayName: 'SMF User',
      email: 'smf@test.com',
      passwordHash: 'hash',
    });
    await db.insert(schema.searchMisses).values({
      id: missId,
      term: 'kalintiak',
      direction: 'lemma',
      hitCount: 2,
      isVisible: true,
      isFulfilled: false,
      hasPendingContribution: false,
      lastSearchedAt: new Date('2026-11-30T01:00:00Z'),
      createdAt: new Date('2026-11-30T01:00:00Z'),
    });
  });

  it('sets is_fulfilled when published lemma matches', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    await db.insert(schema.words).values({
      id: wordId,
      lemma: 'kalintiak',
      languageId: langId,
      status: 'published',
      isVerified: true,
      createdBy: userId,
      wordType: 'word',
    });

    await syncSearchMissFlagsById(db, missId);

    const [row] = await db
      .select()
      .from(schema.searchMisses)
      .where(eq(schema.searchMisses.id, missId))
      .limit(1);
    expect(row?.isFulfilled).toBe(true);
    expect(row?.hasPendingContribution).toBe(false);
  });

  it('sets has_pending_contribution when pending contrib linked', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    await db.insert(schema.words).values({
      id: wordId,
      lemma: 'kalintiak-draft',
      languageId: langId,
      status: 'pending_review',
      isVerified: false,
      createdBy: userId,
      wordType: 'word',
    });
    await db.insert(schema.contributions).values({
      id: contribId,
      userId,
      entityType: 'word',
      entityId: wordId,
      action: 'create',
      status: 'pending',
      searchMissId: missId,
    });

    await syncSearchMissFlagsById(db, missId);

    const [row] = await db
      .select()
      .from(schema.searchMisses)
      .where(eq(schema.searchMisses.id, missId))
      .limit(1);
    expect(row?.hasPendingContribution).toBe(true);
    expect(row?.isFulfilled).toBe(false);
  });

  it('clears has_pending when last pending rejected', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    await db.insert(schema.words).values({
      id: wordId,
      lemma: 'kalintiak-draft',
      languageId: langId,
      status: 'pending_review',
      isVerified: false,
      createdBy: userId,
      wordType: 'word',
    });
    await db.insert(schema.contributions).values({
      id: contribId,
      userId,
      entityType: 'word',
      entityId: wordId,
      action: 'create',
      status: 'pending',
      searchMissId: missId,
    });

    await syncSearchMissFlagsById(db, missId);
    let [row] = await db
      .select()
      .from(schema.searchMisses)
      .where(eq(schema.searchMisses.id, missId))
      .limit(1);
    expect(row?.hasPendingContribution).toBe(true);

    await db
      .update(schema.contributions)
      .set({ status: 'rejected' })
      .where(eq(schema.contributions.id, contribId));
    await syncSearchMissFlagsById(db, missId);

    [row] = await db
      .select()
      .from(schema.searchMisses)
      .where(eq(schema.searchMisses.id, missId))
      .limit(1);
    expect(row?.hasPendingContribution).toBe(false);
  });

  it('sync by term updates matching miss', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    await db.insert(schema.words).values({
      id: wordId,
      lemma: 'kalintiak',
      languageId: langId,
      status: 'published',
      isVerified: true,
      createdBy: userId,
      wordType: 'word',
    });

    await syncSearchMissFlagsByTerm(db, '  Kalintiak ', 'lemma');

    const [row] = await db
      .select()
      .from(schema.searchMisses)
      .where(eq(schema.searchMisses.id, missId))
      .limit(1);
    expect(row?.isFulfilled).toBe(true);
  });
});
