import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import { viewerKey } from '@/shared/http/viewer-key';
import type { AppVariables } from '@/shared/types';
import type { MerangkaiController } from './merangkai.controller';
import {
  merangkaiDailyLeaderboardQuerySchema,
  merangkaiSessionParamsSchema,
  merangkaiStartBodySchema,
  merangkaiSubmitBodySchema,
} from './validators/merangkai.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const okUnknown = z.object({ success: z.literal(true), data: z.unknown() });

export function createPublicMerangkaiRoutes(deps: {
  controller: MerangkaiController;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 120, duration: 60 }));
  routes.use('*', deps.optionalAuthenticate);

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/leaderboard/daily',
      tags: ['Merangkai'],
      summary: 'Papan peringkat tantangan harian',
      request: { query: merangkaiDailyLeaderboardQuerySchema },
      responses: {
        200: { description: 'Daftar peringkat', content: json(okUnknown) },
      },
    }),
    (c) =>
      deps.controller.getDailyLeaderboard(
        c,
        c.req.valid('query'),
      ) as never,
  );

  routes.openapi(
    createRoute({
      method: 'post',
      path: '/sessions',
      tags: ['Merangkai'],
      summary: 'Mulai sesi Merangkai',
      request: {
        body: {
          content: { 'application/json': { schema: merangkaiStartBodySchema } },
        },
      },
      responses: {
        200: { description: 'Sesi baru', content: json(okUnknown) },
        410: { description: 'Seed gagal', content: json(errorResponseSchema) },
      },
    }),
    (c) => deps.controller.start(c, c.req.valid('json')) as never,
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/sessions/{id}',
      tags: ['Merangkai'],
      summary: 'Restore sesi Merangkai',
      request: { params: merangkaiSessionParamsSchema },
      responses: {
        200: { description: 'Sesi', content: json(okUnknown) },
        404: { description: 'Tidak ada', content: json(errorResponseSchema) },
      },
    }),
    (c) =>
      deps.controller.getSession(c, c.req.valid('param').id) as never,
  );

  routes.use(
    '/sessions/:id/submit',
    rateLimit({
      points: 30,
      duration: 60,
      keyFn: (c) => viewerKey(c),
    }),
  );

  routes.openapi(
    createRoute({
      method: 'post',
      path: '/sessions/{id}/submit',
      tags: ['Merangkai'],
      summary: 'Submit rantai hex',
      request: {
        params: merangkaiSessionParamsSchema,
        body: {
          content: {
            'application/json': { schema: merangkaiSubmitBodySchema },
          },
        },
      },
      responses: {
        200: { description: 'Hasil submit', content: json(okUnknown) },
        404: { description: 'Tidak ada', content: json(errorResponseSchema) },
      },
    }),
    (c) =>
      deps.controller.submit(
        c,
        c.req.valid('param').id,
        c.req.valid('json'),
      ) as never,
  );

  return routes;
}