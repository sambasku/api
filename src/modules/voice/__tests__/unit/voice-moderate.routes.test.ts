import { describe, expect, it, vi } from 'vitest';
import { createMiddleware } from 'hono/factory';
import type { AppVariables } from '@/shared/types';
import { createVoiceRoutes } from '../../presentation/v1/voice.routes';
import type { VoiceController } from '../../presentation/v1/voice.controller';

describe('POST /moderate/kick|mute auth wiring', () => {
  it('200 kick memanggil controller.moderate(kick)', async () => {
    const moderate = vi.fn(
      async (c: { json: (b: unknown, s: number) => Response }) =>
        c.json(
          {
            success: true,
            data: {
              action: 'kick',
              identity: '01TARGETVOICE0000000000001',
              room: 'sambasku-global',
              denied_until: '2026-12-03T14:15:00.000Z',
              muted_count: null,
            },
          },
          200,
        ),
    );
    const authenticate = createMiddleware<{ Variables: AppVariables }>(
      async (c, next) => {
        c.set('user', {
          user_id: '01ACTORVOICE00000000000001',
          roles: ['reviewer'],
          role: 'reviewer',
        } as AppVariables['user']);
        await next();
      },
    );
    const app = createVoiceRoutes({
      controller: { moderate } as unknown as VoiceController,
      authenticate,
    });

    const res = await app.request('/moderate/kick', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identity: '01TARGETVOICE0000000000001' }),
    });
    expect(res.status).toBe(200);
    expect(moderate).toHaveBeenCalledWith(expect.anything(), 'kick');
  });

  it('200 mute memanggil controller.moderate(mute)', async () => {
    const moderate = vi.fn(
      async (c: { json: (b: unknown, s: number) => Response }) =>
        c.json(
          {
            success: true,
            data: {
              action: 'mute',
              identity: '01TARGETVOICE0000000000001',
              room: 'sambasku-global',
              denied_until: null,
              muted_count: 1,
            },
          },
          200,
        ),
    );
    const authenticate = createMiddleware<{ Variables: AppVariables }>(
      async (c, next) => {
        c.set('user', {
          user_id: '01ACTORVOICE00000000000001',
          roles: ['admin'],
          role: 'admin',
        } as AppVariables['user']);
        await next();
      },
    );
    const app = createVoiceRoutes({
      controller: { moderate } as unknown as VoiceController,
      authenticate,
    });

    const res = await app.request('/moderate/mute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identity: '01TARGETVOICE0000000000001' }),
    });
    expect(res.status).toBe(200);
    expect(moderate).toHaveBeenCalledWith(expect.anything(), 'mute');
  });
});
