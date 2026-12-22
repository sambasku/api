import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import type { AppVariables } from '@/shared/types';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import {
  countsAsActivity,
  createRecordActivityDayMiddleware,
} from '../../presentation/record-activity-day.middleware';

describe('countsAsActivity', () => {
  it.each([
    ['POST', '/api/v1/votes'],
    ['PUT', '/api/v1/jinye/x/reactions'],
    ['POST', '/api/v1/bekesah'],
    ['POST', '/api/v1/place-contributions'],
    ['POST', '/api/v1/usaha-contributions/suggest-edit'],
    ['PATCH', '/api/v1/admin/words/x/verify'],
    ['POST', '/api/v1/admin/contributions/x/correct'],
    ['POST', '/api/v1/admin/place-contributions/x/reject'],
  ])('%s %s dihitung', (method, path) => {
    expect(countsAsActivity(method, path)).toBe(true);
  });

  it.each([
    ['GET', '/api/v1/votes'],
    ['DELETE', '/api/v1/jinye/x/reactions'],
    ['POST', '/api/v1/auth/login'],
    ['POST', '/api/v1/device/register'],
    ['POST', '/api/v1/notifications/read-all'],
    ['POST', '/api/v1/app-engagement/sessions'],
    ['PATCH', '/api/v1/me/profile'],
    ['POST', '/api/v1/users/me/avatar'],
    ['POST', '/api/v1/places/x/view'],
    ['POST', '/api/v1/jinye/x/views'],
    ['POST', '/api/v1/chat/ping'],
  ])('%s %s tidak dihitung', (method, path) => {
    expect(countsAsActivity(method, path)).toBe(false);
  });
});

describe('createRecordActivityDayMiddleware', () => {
  function build(userId: string | null, status: 201 | 400) {
    const mark = vi.fn(async () => undefined);
    const app = new Hono<{ Variables: AppVariables }>();
    app.use('/api/v1/*', createRecordActivityDayMiddleware(mark));
    app.post('/api/v1/votes', (c) => {
      if (userId) c.set('user', { user_id: userId, roles: [], role: 'contributor' });
      return c.json({}, status);
    });
    return { mark, send: () => app.request('/api/v1/votes', { method: 'POST' }) };
  }

  it('aksi sukses user login dicatat', async () => {
    const { mark, send } = build('u1', 201);
    expect((await send()).status).toBe(201);
    expect(mark).toHaveBeenCalledWith('u1');
  });

  it.each([
    ['gagal', 'u1', 400],
    ['tamu', null, 201],
    ['anonim', ANONIM_USER_ID, 201],
  ] as const)('%s tidak dicatat', async (_label, userId, status) => {
    const { mark, send } = build(userId, status);
    await send();
    expect(mark).not.toHaveBeenCalled();
  });
});
