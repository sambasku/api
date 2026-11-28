import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { getTestDb } from '@/shared/database/drizzle/test-client';
import { users } from '@/shared/database/drizzle/schema';
import { chatMessageModerationSnapshots } from '@/shared/database/drizzle/schema/chat.schema';
import { truncateAll } from '@/shared/database/drizzle/test-utils';
import { ChatRepositoryImpl } from '../../infrastructure/chat.repository.impl';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const AUTHOR = ulid26('01TESTCHAUTHOR');
const MODERATOR = ulid26('01TESTCHMOD');

describe.skipIf(!hasTestDb)('ChatRepositoryImpl.listModerationSnapshots (integration)', () => {
  const repo = new ChatRepositoryImpl(getTestDb());

  async function sendAndDelete(body: string, deletedBy: string, reason: string) {
    const msg = await repo.create({
      channel: 'public',
      userId: AUTHOR,
      username: 'chauthor',
      displayName: 'Penulis',
      avatarUrl: null,
      kind: 'text',
      body,
      stickerId: null,
      replyToId: null,
      replySnippet: null,
      replyUsername: null,
    });
    await repo.tombstone({ id: msg.id, deletedBy, reason });
    return msg;
  }

  beforeEach(async () => {
    const db = getTestDb();
    await truncateAll(db);
    // truncateAll belum mencakup tabel salinan moderasi.
    await db.delete(chatMessageModerationSnapshots);
    await db.insert(users).values([
      { id: AUTHOR, email: 'chauthor@test.com', username: 'chauthor' },
      { id: MODERATOR, email: 'chmod@test.com', username: 'chmoderator' },
    ]);
  });

  it('kosong bila belum ada pesan terhapus', async () => {
    const res = await repo.listModerationSnapshots({ limit: 10 });
    expect(res).toEqual({ items: [], hasMore: false });
  });

  it('terbaru dulu, isi asli terbaca, username penghapus ter-join, pesan hidup tidak ikut', async () => {
    const first = await sendAndDelete('pesan pertama', AUTHOR, 'author');
    const second = await sendAndDelete('pesan kedua', MODERATOR, 'moderation');
    await repo.create({
      channel: 'public',
      userId: AUTHOR,
      username: 'chauthor',
      displayName: 'Penulis',
      avatarUrl: null,
      kind: 'text',
      body: 'masih hidup',
      stickerId: null,
      replyToId: null,
      replySnippet: null,
      replyUsername: null,
    });

    const res = await repo.listModerationSnapshots({ limit: 10 });

    expect(res.hasMore).toBe(false);
    expect(res.items.map((i) => i.messageId)).toEqual([second.id, first.id]);
    expect(res.items[0]).toMatchObject({
      body: 'pesan kedua',
      deletedBy: MODERATOR,
      deletedByUsername: 'chmoderator',
      deletionReason: 'moderation',
      username: 'chauthor',
    });
    expect(res.items[1]).toMatchObject({
      body: 'pesan pertama',
      deletedByUsername: 'chauthor',
      deletionReason: 'author',
    });
    expect(res.items[0].snapshotId).toHaveLength(26);
  });

  it('keyset: limit + hasMore + beforeId tidak mengulang atau melewatkan baris', async () => {
    const m1 = await sendAndDelete('satu', AUTHOR, 'author');
    const m2 = await sendAndDelete('dua', AUTHOR, 'author');
    const m3 = await sendAndDelete('tiga', AUTHOR, 'author');

    const page1 = await repo.listModerationSnapshots({ limit: 2 });
    expect(page1.hasMore).toBe(true);
    expect(page1.items.map((i) => i.messageId)).toHaveLength(2);

    const cursor = page1.items[page1.items.length - 1].snapshotId;
    const page2 = await repo.listModerationSnapshots({ limit: 2, beforeId: cursor });
    expect(page2.hasMore).toBe(false);

    const all = [...page1.items, ...page2.items].map((i) => i.messageId);
    expect(new Set(all)).toEqual(new Set([m1.id, m2.id, m3.id]));
    expect(all).toHaveLength(3);
  });
});
