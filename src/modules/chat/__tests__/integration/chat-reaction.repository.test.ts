import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { eq, and } from 'drizzle-orm';
import { getTestDb } from '@/shared/database/drizzle/test-client';
import { users } from '@/shared/database/drizzle/schema';
import { chatMessages } from '@/shared/database/drizzle/schema/chat.schema';
import { chatReactions } from '@/shared/database/drizzle/schema/chat-reactions.schema';
import { truncateAll } from '@/shared/database/drizzle/test-utils';
import { ChatReactionRepositoryImpl } from '../../infrastructure/chat-reaction.repository.impl';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const AUTHOR = ulid26('01TESTCHAUTHOR');
const VIEWER = ulid26('01TESTCHVIEWER');
const MSG = ulid26('01TESTCHMSG');

describe.skipIf(!hasTestDb)('ChatReactionRepositoryImpl.upsert (integration)', () => {
  const repo = new ChatReactionRepositoryImpl(getTestDb());

  beforeEach(async () => {
    const db = getTestDb();
    await truncateAll(db);
    await db.delete(chatReactions);
    await db.insert(users).values([
      { id: AUTHOR, email: 'chauthor@test.com', username: 'chauthor' },
      { id: VIEWER, email: 'chviewer@test.com', username: 'chviewer' },
    ]);
    await db.insert(chatMessages).values({
      id: MSG,
      channel: 'public',
      userId: AUTHOR,
      username: 'chauthor',
      displayName: 'Penulis',
      kind: 'text',
      body: 'hai',
    });
  });

  it('insert baru → same-kind no-op → ganti kind', async () => {
    const first = await repo.upsert({
      messageId: MSG,
      userId: VIEWER,
      kind: 'love',
    });
    expect(first).toEqual({ inserted: true, previousKind: null });

    const same = await repo.upsert({
      messageId: MSG,
      userId: VIEWER,
      kind: 'love',
    });
    expect(same.inserted).toBe(false);
    expect(same.previousKind).toBe('love');

    const changed = await repo.upsert({
      messageId: MSG,
      userId: VIEWER,
      kind: 'haha',
    });
    expect(changed.inserted).toBe(false);
    expect(changed.previousKind).not.toBeNull();
    expect(changed.previousKind).not.toBe('haha');

    const db = getTestDb();
    const rows = await db
      .select()
      .from(chatReactions)
      .where(
        and(eq(chatReactions.messageId, MSG), eq(chatReactions.userId, VIEWER)),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('haha');
    expect(rows[0].updatedAt).not.toBeNull();
  });
});
