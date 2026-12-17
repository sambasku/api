import { describe, expect, it, vi } from 'vitest';
import { createMiddleware } from 'hono/factory';
import type { AppVariables } from '@/shared/types';
import { createJinyeRoutes } from '../../presentation/v1/jinye.routes';
import type { JinyeController } from '../../presentation/v1/jinye.controller';

const JINYE_ID = '01M9ZA8571WHJCRQ2PT4RQ6PWP';

/**
 * Regresi mobile#517: POST `/:id/comments/audio` kena wildcard
 * `/:id/comments/*` yang hanya mengunci DELETE/PATCH. Token valid
 * tidak pernah dibaca, lalu `requireUser` membalas "Kamu belum login".
 */
describe('jinye comment audio auth wiring', () => {
  it('POST /:id/comments/audio memakai authenticate (401 tanpa token)', async () => {
    const createCommentAudio = vi.fn(
      async (c: { json: (b: unknown, s: number) => Response }) =>
        c.json(
          {
            success: false,
            error_code: 'UNAUTHORIZED',
            message: 'Kamu belum login',
            details: null,
          },
          401,
        ),
    );
    const authenticate = createMiddleware<{ Variables: AppVariables }>(async (c) =>
      c.json(
        {
          success: false,
          error_code: 'UNAUTHORIZED',
          message: 'Token tidak disertakan',
          details: null,
        },
        401,
      ),
    );
    const app = createJinyeRoutes({
      controller: { createCommentAudio } as unknown as JinyeController,
      authenticate,
    });

    const res = await app.request(`/${JINYE_ID}/comments/audio`, {
      method: 'POST',
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { message: string };
    expect(body.message).toBe('Token tidak disertakan');
    expect(createCommentAudio).not.toHaveBeenCalled();
  });

  it('POST /:id/comments/audio dengan sesi valid memanggil controller', async () => {
    const createCommentAudio = vi.fn(
      async (c: { json: (b: unknown, s: number) => Response }) =>
        c.json({ success: true, data: {} }, 201),
    );
    const authenticate = createMiddleware<{ Variables: AppVariables }>(
      async (_c, next) => next(),
    );
    const app = createJinyeRoutes({
      controller: { createCommentAudio } as unknown as JinyeController,
      authenticate,
    });

    const res = await app.request(`/${JINYE_ID}/comments/audio`, {
      method: 'POST',
    });

    expect(res.status).toBe(201);
    expect(createCommentAudio).toHaveBeenCalledTimes(1);
  });
});
