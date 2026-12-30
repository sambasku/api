import { describe, expect, it, vi } from 'vitest';
import { createMiddleware } from 'hono/factory';
import type { AppVariables } from '@/shared/types';
import { createBejanjangLokRoutes } from '../../presentation/v1/bejanjang-lok.routes';
import { BejanjangLokController } from '../../presentation/v1/bejanjang-lok.controller';

describe('POST /ticket', () => {
  it('tamu memanggil use case tanpa user id', async () => {
    const execute = vi.fn().mockResolvedValue({
      ticket: 't',
      relayUrl: 'wss://relay.example',
      expiresIn: 60,
    });
    const optionalAuthenticate = createMiddleware<{ Variables: AppVariables }>(
      async (_c, next) => {
        await next();
      },
    );
    const app = createBejanjangLokRoutes({
      controller: new BejanjangLokController({ execute } as never),
      optionalAuthenticate,
    });
    const res = await app.request('/ticket', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: true;
      data: { ticket: string; relay_url: string; expires_in: number };
    };
    expect(body.data).toEqual({
      ticket: 't',
      relay_url: 'wss://relay.example',
      expires_in: 60,
    });
    expect(execute).toHaveBeenCalledWith(null);
  });

  it('login meneruskan user id', async () => {
    const execute = vi.fn().mockResolvedValue({
      ticket: 't2',
      relayUrl: 'wss://relay.example',
      expiresIn: 60,
    });
    const optionalAuthenticate = createMiddleware<{ Variables: AppVariables }>(
      async (c, next) => {
        c.set('user', {
          user_id: 'u1',
          roles: ['contributor'],
          role: 'contributor',
        });
        await next();
      },
    );
    const app = createBejanjangLokRoutes({
      controller: new BejanjangLokController({ execute } as never),
      optionalAuthenticate,
    });
    const res = await app.request('/ticket', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(execute).toHaveBeenCalledWith('u1');
  });
});
