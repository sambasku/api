import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import { viewerKey } from '@/shared/http/viewer-key';
import type { AppVariables } from '@/shared/types';
import type { TujumanController } from './tujuman.controller';
import { tujumanGuessBodySchema } from './validators/tujuman.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const okUnknown = z.object({ success: z.literal(true), data: z.unknown() });

export function createPublicTujumanRoutes(deps: {
  controller: TujumanController;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 120, duration: 60 }));
  routes.use('*', deps.optionalAuthenticate);

  const guessRoute = createRoute({
    method: 'post',
    path: '/guess',
    tags: ['Tujuman'],
    summary: 'Kirim tebakan Tujuman',
    request: {
      body: {
        content: { 'application/json': { schema: tujumanGuessBodySchema } },
      },
    },
    responses: {
      200: { description: 'Hasil tebakan', content: json(okUnknown) },
      409: {
        description: 'Puzzle sudah selesai',
        content: json(errorResponseSchema),
      },
      410: {
        description: 'Puzzle tidak aktif',
        content: json(errorResponseSchema),
      },
      429: {
        description: 'Terlalu sering',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.use(
    '/guess',
    rateLimit({
      points: 30,
      duration: 60,
      keyFn: (c) => viewerKey(c),
    }),
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/today',
      tags: ['Tujuman'],
      summary: 'Puzzle harian Tujuman',
      responses: {
        200: { description: 'Puzzle hari ini', content: json(okUnknown) },
      },
    }),
    (c) => deps.controller.getToday(c) as never,
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/practice',
      tags: ['Tujuman'],
      summary: 'Puzzle latihan acak',
      responses: {
        200: { description: 'Puzzle latihan', content: json(okUnknown) },
      },
    }),
    (c) => deps.controller.getPractice(c) as never,
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/shares/{id}',
      tags: ['Tujuman'],
      summary: 'Detail share kemenangan Tujuman (linimasa)',
      request: { params: z.object({ id: z.string().min(1).max(80) }) },
      responses: {
        200: { description: 'Detail share', content: json(okUnknown) },
        404: { description: 'Tidak ada / disembunyikan', content: json(errorResponseSchema) },
      },
    }),
    (c) => deps.controller.getShare(c, c.req.valid('param').id) as never,
  );

  routes.openapi(guessRoute, (c) =>
    deps.controller.submitGuess(c, c.req.valid('json')) as never,
  );

  return routes;
}

/** Share menang ke feed. Hanya path kanonik, wajib login. */
export function createAuthTujumanRoutes(deps: {
  controller: TujumanController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', deps.authenticate);
  routes.use('*', rateLimit({ points: 10, duration: 60 }));
  routes.use(
    '*',
    bodyLimit({
      maxSize: 6 * 1024 * 1024,
      onError: (c) =>
        c.json(
          {
            success: false as const,
            error_code: 'IMAGE_TOO_LARGE',
            message: 'File gambar terlalu besar (maks 5 MB)',
          },
          400,
        ),
    }),
  );

  routes.openapi(
    createRoute({
      method: 'post',
      path: '/share',
      tags: ['Tujuman'],
      summary: 'Bagikan kemenangan Tujuman ke linimasa (multipart puzzle_id + file)',
      responses: {
        200: { description: 'Event feed tertulis', content: json(okUnknown) },
        400: { description: 'Gambar atau puzzle tidak valid', content: json(errorResponseSchema) },
        401: { description: 'Belum masuk', content: json(errorResponseSchema) },
        404: { description: 'Play tidak ada di akun ini', content: json(errorResponseSchema) },
        409: { description: 'Belum menang', content: json(errorResponseSchema) },
      },
    }),
    (c) => deps.controller.shareWin(c) as never,
  );

  return routes;
}