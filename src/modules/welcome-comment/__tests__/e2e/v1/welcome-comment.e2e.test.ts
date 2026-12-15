import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Welcome comments E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let joinedUsername: string;
  let commenterToken: string;
  let joinedId: string;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const send = (method: string, path: string, body?: unknown, token?: string) =>
    request(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { users, activityEvents } = schema;
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    app = (await import('@/app')).app;

    for (const [name, email] of [
      ['welcjoin', 'welcome_join@test.com'],
      ['welcgreet', 'welcome_greet@test.com'],
    ] as const) {
      await send('POST', '/api/v1/auth/register', e2eRegisterBody({ name, email }));
    }
    await db.update(users).set({ emailVerified: true });

    const joined = (
      await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(eq(users.email, 'welcome_join@test.com'))
        .limit(1)
    )[0]!;
    joinedId = joined.id;
    joinedUsername = joined.username;

    await db.insert(activityEvents).values({
      kind: 'user_joined',
      actorId: joinedId,
      targetId: joinedId,
      dedupeKey: `joined:${joinedId}`,
      occurredAt: new Date(),
      visibility: 'public',
    });

    const loginRes = await send('POST', '/api/v1/auth/login', {
      email: 'welcome_greet@test.com',
      password: 'Password123',
    });
    const loginBody = (await loginRes.json()) as {
      data: { access_token: string };
    };
    commenterToken = loginBody.data.access_token;
  });

  it('POST sapaan + GET list + feed welcome_comment_created', async () => {
    const createRes = await send(
      'POST',
      `/api/v1/users/${joinedUsername}/welcome/comments`,
      { body: 'Selamat datang di SambasKu ya' },
      commenterToken,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { id: string; body: string };
    };
    expect(created.data.body).toContain('Selamat datang');

    const listRes = await send(
      'GET',
      `/api/v1/users/${joinedUsername}/welcome/comments`,
    );
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as {
      data: { items: Array<{ id: string }> };
    };
    expect(list.data.items.some((i) => i.id === created.data.id)).toBe(true);

    // Tanpa Bearer: exclude-self tidak menelan event aktor sapaan.
    const feedRes = await send(
      'GET',
      '/api/v1/activity?category=joined&limit=20',
    );
    expect(feedRes.status).toBe(200);
    const feed = (await feedRes.json()) as {
      data: Array<{
        kind: string;
        body?: string;
        target?: { type?: string; id?: string } | null;
      }>;
    };
    const welcomeComment = feed.data.find(
      (i) =>
        i.kind === 'welcome' &&
        i.target?.type === 'welcome' &&
        i.target?.id === joinedUsername,
    );
    expect(welcomeComment).toBeDefined();
    expect(welcomeComment?.body).toContain('Selamat datang');
  });
});
