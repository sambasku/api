import { createClient } from '@libsql/client';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/shared/database/drizzle/schema';
import { hashtagQuotaEvents, hashtagUses, hashtags, users } from '@/shared/database/drizzle/schema';
import {
  HASHTAG_TAGGED_POSTS_PER_HOUR,
  IndexHashtagsService,
} from '../../application/index-hashtags.service';
import { HashtagIndexRepositoryImpl } from '../../infrastructure/hashtag-index.repository.impl';

const AUTHOR = '01JQUOTA000000000000000001';
const OTHER = '01JQUOTA000000000000000002';
const NOW = new Date('2026-12-18T06:00:00.000Z');
const OLD = new Date(NOW.getTime() - 4 * 60 * 60 * 1000);
const HOUR_AGO = new Date(NOW.getTime() - 60 * 60 * 1000);
const DAY_AGO = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);

describe('hashtag quota survives clear', () => {
  const client = createClient({ url: ':memory:' });
  const db = drizzle(client, { schema });
  const repo = new HashtagIndexRepositoryImpl(db);
  const service = new IndexHashtagsService(repo, () => NOW);

  beforeAll(async () => {
    await client.execute('PRAGMA foreign_keys = ON');
    await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
    await db.insert(users).values([
      { id: AUTHOR, username: 'quotaa', email: 'quotaa@test.com', passwordHash: 'x' },
      { id: OTHER, username: 'quotab', email: 'quotab@test.com', passwordHash: 'x' },
    ]);
  });

  afterAll(() => {
    client.close();
  });

  it('hapus lalu post ulang tetap menghitung kuota jam, tag baru tetap milik pembuat', async () => {
    await service.indexHashtags({
      sourceKind: 'discussion',
      sourceId: 'disc-a',
      authorId: AUTHOR,
      body: 'halo #brandnew',
      createdAt: NOW,
    });
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(1);

    await service.indexHashtags({
      sourceKind: 'discussion',
      sourceId: 'disc-a',
      authorId: AUTHOR,
      body: 'edit #brandnew #lain',
      createdAt: OLD,
    });
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(1);
    const editedUses = await db
      .select({ createdAt: hashtagUses.createdAt })
      .from(hashtagUses)
      .where(eq(hashtagUses.sourceId, 'disc-a'));
    expect(editedUses.length).toBeGreaterThan(0);
    expect(editedUses.every((row) => row.createdAt.getTime() === OLD.getTime())).toBe(true);

    await service.clearHashtagsForSource({
      sourceKind: 'discussion',
      sourceId: 'disc-a',
    });
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(1);
    expect(await repo.countIntroducedTagsSince(AUTHOR, DAY_AGO)).toBe(2);
    const tagRows = await db
      .select({ tag: hashtags.tag, createdBy: hashtags.createdBy })
      .from(hashtags);
    expect(tagRows).toEqual(
      expect.arrayContaining([
        { tag: 'brandnew', createdBy: AUTHOR },
        { tag: 'lain', createdBy: AUTHOR },
      ]),
    );
    const usesAfterClear = await db.select({ id: hashtagUses.id }).from(hashtagUses);
    expect(usesAfterClear).toHaveLength(0);

    await service.indexHashtags({
      sourceKind: 'chat',
      sourceId: 'other-msg',
      authorId: OTHER,
      body: 'ikut #brandnew',
      createdAt: NOW,
    });
    const brand = await db
      .select({ createdBy: hashtags.createdBy })
      .from(hashtags)
      .where(eq(hashtags.tag, 'brandnew'));
    expect(brand[0]?.createdBy).toBe(AUTHOR);
    expect(await repo.countIntroducedTagsSince(OTHER, DAY_AGO)).toBe(0);

    await service.indexHashtags({
      sourceKind: 'discussion',
      sourceId: 'disc-a',
      authorId: AUTHOR,
      body: 'ulang #brandnew',
      createdAt: NOW,
    });
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(2);

    for (let i = 0; i < HASHTAG_TAGGED_POSTS_PER_HOUR - 2; i += 1) {
      await service.indexHashtags({
        sourceKind: 'discussion',
        sourceId: `disc-fill-${i}`,
        authorId: AUTHOR,
        body: '#brandnew',
        createdAt: NOW,
      });
    }
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(
      HASHTAG_TAGGED_POSTS_PER_HOUR,
    );

    await service.clearHashtagsForSource({
      sourceKind: 'discussion',
      sourceId: 'disc-a',
    });
    expect(await repo.countTaggedPostsSince(AUTHOR, HOUR_AGO)).toBe(
      HASHTAG_TAGGED_POSTS_PER_HOUR,
    );

    await service.indexHashtags({
      sourceKind: 'discussion',
      sourceId: 'disc-over',
      authorId: AUTHOR,
      body: '#brandnew',
      createdAt: NOW,
    });
    const overflow = await db
      .select({ id: hashtagUses.id })
      .from(hashtagUses)
      .where(eq(hashtagUses.sourceId, 'disc-over'));
    expect(overflow).toHaveLength(0);
    const events = await db
      .select({ id: hashtagQuotaEvents.id })
      .from(hashtagQuotaEvents)
      .where(eq(hashtagQuotaEvents.authorId, AUTHOR));
    expect(events).toHaveLength(HASHTAG_TAGGED_POSTS_PER_HOUR);
  });
});
