import { describe, expect, it, vi } from 'vitest';
import { createMiddleware } from 'hono/factory';
import type { AppVariables } from '@/shared/types';
import { createChatAdminRoutes } from '../../presentation/v1/chat-admin.routes';
import type { ChatModerationSnapshotListItem } from '../../domain/entities/chat-message.entity';

const ADMIN = '01ADMINROUTE00000000000001';

function makeItem(n: number): ChatModerationSnapshotListItem {
  return {
    snapshotId: `01SNAP${String(n).padStart(20, '0')}`,
    messageId: `01MSG${String(n).padStart(21, '0')}`,
    userId: ADMIN,
    username: 'rani',
    displayName: 'Rani',
    kind: 'text',
    body: `isi ${n}`,
    stickerId: null,
    replyToId: null,
    replySnippet: null,
    revisions: [],
    messageCreatedAt: new Date('2026-11-28T10:00:00.000Z'),
    deletedAt: new Date('2026-11-28T10:05:00.000Z'),
    deletedBy: ADMIN,
    deletedByUsername: 'rani',
    deletionReason: 'author',
    snapshotAt: new Date('2026-11-28T10:05:00.000Z'),
  };
}

function makeApp(roles: string[], page: { items: ChatModerationSnapshotListItem[]; hasMore: boolean }) {
  const execute = vi.fn(async () => page);
  const authenticate = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    c.set('user', { user_id: ADMIN, roles } as never);
    await next();
  });
  const routes = createChatAdminRoutes({
    getSnapshot: { execute: vi.fn() } as never,
    listDeleted: { execute } as never,
    authenticate,
  });
  return { routes, execute };
}

describe('GET /messages/deleted (admin chat routes)', () => {
  it('admin: bentuk envelope + meta cursor dari id baris terakhir saat has_more', async () => {
    const { routes, execute } = makeApp(['admin'], { items: [makeItem(3), makeItem(2)], hasMore: true });

    const res = await routes.request('/messages/deleted?limit=2');
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: Array<Record<string, unknown>>;
      meta: { limit: number; next_cursor: string | null; has_more: boolean };
    };

    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(2);
    expect(json.data[0]).toMatchObject({
      message_id: makeItem(3).messageId,
      body: 'isi 3',
      deleted_by_username: 'rani',
      deletion_reason: 'author',
      deleted_at: '2026-11-28T10:05:00.000Z',
    });
    expect(json.meta).toEqual({ limit: 2, next_cursor: makeItem(2).snapshotId, has_more: true });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ actorId: ADMIN, limit: 2, beforeId: undefined }));
  });

  it('halaman terakhir: next_cursor null', async () => {
    const { routes } = makeApp(['root'], { items: [makeItem(1)], hasMore: false });
    const res = await routes.request('/messages/deleted');
    const json = (await res.json()) as { meta: { limit: number; next_cursor: string | null; has_more: boolean } };
    expect(json.meta).toEqual({ limit: 20, next_cursor: null, has_more: false });
  });

  it('cursor query diteruskan sebagai beforeId', async () => {
    const cursor = makeItem(5).snapshotId;
    const { routes, execute } = makeApp(['admin'], { items: [], hasMore: false });
    const res = await routes.request(`/messages/deleted?cursor=${cursor}`);
    expect(res.status).toBe(200);
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ beforeId: cursor }));
  });

  it('reviewer ditolak 403 dan use case tidak dipanggil', async () => {
    const { routes, execute } = makeApp(['reviewer'], { items: [], hasMore: false });
    const res = await routes.request('/messages/deleted');
    expect(res.status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it('limit di luar batas ditolak validasi (400)', async () => {
    const { routes, execute } = makeApp(['admin'], { items: [], hasMore: false });
    const res = await routes.request('/messages/deleted?limit=500');
    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });
});
