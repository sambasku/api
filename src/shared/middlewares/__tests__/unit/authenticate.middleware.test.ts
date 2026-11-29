import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables } from '@/shared/types';
import {
  createOptionalAuthenticateMiddleware,
  createSoftAuthenticateMiddleware,
} from '../../authenticate.middleware';

describe('authenticate middleware variants', () => {
  it('optionalAuth: token expired → 401 TOKEN_EXPIRED', async () => {
    const app = new Hono<{ Variables: AppVariables }>();
    app.use(
      '*',
      createOptionalAuthenticateMiddleware(async () => {
        throw new UnauthorizedError('TOKEN_EXPIRED', 'Access token kadaluarsa');
      }),
    );
    app.get('/x', (c) => c.json({ ok: true, user: c.get('user') ?? null }));

    const res = await app.request('/x', {
      headers: { Authorization: 'Bearer expired' },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error_code: string };
    expect(body.error_code).toBe('TOKEN_EXPIRED');
  });

  it('softAuth: token expired → lanjut tamu (200, user null)', async () => {
    const app = new Hono<{ Variables: AppVariables }>();
    app.use(
      '*',
      createSoftAuthenticateMiddleware(async () => {
        throw new UnauthorizedError('TOKEN_EXPIRED', 'Access token kadaluarsa');
      }),
    );
    app.get('/x', (c) => c.json({ ok: true, user: c.get('user') ?? null }));

    const res = await app.request('/x', {
      headers: { Authorization: 'Bearer expired' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, user: null });
  });

  it('softAuth: tanpa token → 200 tamu', async () => {
    const app = new Hono<{ Variables: AppVariables }>();
    app.use(
      '*',
      createSoftAuthenticateMiddleware(async () => {
        throw new Error('should not verify');
      }),
    );
    app.get('/x', (c) => c.json({ ok: true, user: c.get('user') ?? null }));

    const res = await app.request('/x');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, user: null });
  });
});
