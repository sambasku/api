import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/logging/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { Hono, type MiddlewareHandler } from 'hono';
import * as schema from '@/shared/database/drizzle/schema';
import { errorHandler } from '@/shared/middlewares/error-handler.middleware';
import type { AppVariables } from '@/shared/types';
import { generateId } from '@/shared/utils/ulid';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { createBejelujorSyncRoutes } from '../../presentation/v1/bejelujor-sync.routes';

const NOW = '2026-12-03T00:00:00.000Z';

/** Anggap header `x-user` = user yang login. Tanpa header = 401. */
const fakeAuth: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const userId = c.req.header('x-user');
  if (!userId) return c.json({ success: false, error_code: 'UNAUTHORIZED', message: 'login' }, 401);
  c.set('user', { user_id: userId } as never);
  await next();
};

let app: Hono<{ Variables: AppVariables }>;
let treeId: string;
let personId: string;

beforeAll(async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const service = new BejelujorSyncService({ repo: new BejelujorSyncRepository(db), now: () => NOW });

  app = new Hono<{ Variables: AppVariables }>();
  app.onError(errorHandler);
  app.route('/api/v1/bejelujor', createBejelujorSyncRoutes({ service, authenticate: fakeAuth }));

  treeId = generateId();
  personId = generateId();
  const res = await send('POST', '/api/v1/bejelujor/trees', 'user-owner', {
    tree: { id: treeId, title: 'Route Test' },
    persons: [{ id: personId, name: 'A', sex: 'M', is_living: null, notes: null, updated_at: NOW }],
    families: [],
    family_children: [],
    events: [],
  });
  expect(res.status).toBe(201);
});

function send(method: string, path: string, user: string | null, body?: unknown) {
  const headers: Record<string, string> = {};
  if (user) headers['x-user'] = user;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return app.request(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('route sync bejelujor', () => {
  it('tanpa login: 401', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/changes?since=0`, null);
    expect(res.status).toBe(401);
  });

  it('list my trees: 200 berisi silsilah milik anggota', async () => {
    const res = await send('GET', '/api/v1/bejelujor/trees', 'user-owner');
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: {
        trees: Array<{ id: string; title: string; my_role: string; rev: number }>;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.trees.some((t) => t.id === treeId && t.my_role === 'owner')).toBe(
      true,
    );
  });

  it('list my trees: user tanpa membership dapat daftar kosong', async () => {
    const res = await send('GET', '/api/v1/bejelujor/trees', 'user-orang-lain');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { trees: unknown[] } };
    expect(json.data.trees).toEqual([]);
  });

  it('pull: 200 dengan my_role dan data', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/changes?since=0`, 'user-owner');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: { my_role: string; persons: unknown[] } };
    expect(json.success).toBe(true);
    expect(json.data.my_role).toBe('owner');
    expect(json.data.persons).toHaveLength(1);
  });

  it('rev: 200 dengan angka rev untuk anggota', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/rev`, 'user-owner');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: { rev: number } };
    expect(json.success).toBe(true);
    expect(json.data.rev).toBeGreaterThanOrEqual(1);
  });

  it('rev: bukan anggota 404 TREE_NOT_FOUND', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/rev`, 'user-orang-lain');
    expect(res.status).toBe(404);
    expect((await res.json()) as { error_code: string }).toMatchObject({ error_code: 'TREE_NOT_FOUND' });
  });

  it('pull: bukan anggota 404 TREE_NOT_FOUND', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/changes?since=0`, 'user-orang-lain');
    expect(res.status).toBe(404);
    expect((await res.json()) as { error_code: string }).toMatchObject({ error_code: 'TREE_NOT_FOUND' });
  });

  it('pull: since bukan angka ditolak 400', async () => {
    const res = await send('GET', `/api/v1/bejelujor/trees/${treeId}/changes?since=abc`, 'user-owner');
    expect(res.status).toBe(400);
  });

  it('id silsilah yang bukan ULID ditolak 400', async () => {
    const res = await send('GET', '/api/v1/bejelujor/trees/bukan-ulid/changes?since=0', 'user-owner');
    expect(res.status).toBe(400);
  });

  it('id silsilah huruf kecil lolos cek format', async () => {
    const res = await send(
      'GET',
      '/api/v1/bejelujor/trees/01m8xf61xt8evgejyhsfjzqhr5/changes?since=0',
      'user-owner',
    );
    expect(res.status).toBe(404);
  });

  it('push: 201 op lebih dari 200 ditolak 400', async () => {
    const ops = Array.from({ length: 201 }, () => ({
      op_id: generateId(),
      entity: 'person',
      action: 'upsert',
      id: personId,
      base_rev: 1,
      fields: { name: 'x' },
    }));
    const res = await send('POST', `/api/v1/bejelujor/trees/${treeId}/ops`, 'user-owner', { ops });
    expect(res.status).toBe(400);
  });

  it('push: op valid diterima dengan rejected kosong', async () => {
    const res = await send('POST', `/api/v1/bejelujor/trees/${treeId}/ops`, 'user-owner', {
      ops: [
        {
          op_id: generateId(),
          entity: 'person',
          action: 'upsert',
          id: personId,
          base_rev: 1,
          fields: { name: 'Lewat route' },
        },
      ],
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { rev: number; rejected: unknown[] } };
    expect(json.data.rev).toBe(2);
    expect(json.data.rejected).toEqual([]);
  });

  it('snapshot kedua dengan id sama: 409 TREE_EXISTS', async () => {
    const res = await send('POST', '/api/v1/bejelujor/trees', 'user-owner', {
      tree: { id: treeId, title: 'Route Test' },
      persons: [],
      families: [],
      family_children: [],
      events: [],
    });
    expect(res.status).toBe(409);
    expect((await res.json()) as { error_code: string }).toMatchObject({ error_code: 'TREE_EXISTS' });
  });

  it('hapus: bukan owner 404 (bukan anggota) dan berhasil untuk owner', async () => {
    const stranger = await send('DELETE', `/api/v1/bejelujor/trees/${treeId}`, 'user-orang-lain');
    expect(stranger.status).toBe(404);

    const owner = await send('DELETE', `/api/v1/bejelujor/trees/${treeId}`, 'user-owner');
    expect(owner.status).toBe(200);

    const after = await send('GET', `/api/v1/bejelujor/trees/${treeId}/changes?since=0`, 'user-owner');
    expect(after.status).toBe(404);
  });
});
