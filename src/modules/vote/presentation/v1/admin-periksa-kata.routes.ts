import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { createRoute } from '@hono/zod-openapi';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { AdminPeriksaKataController } from './admin-periksa-kata.controller';
import {
  periksaKataStatsQuerySchema,
  periksaKataStatsResponseSchema,
} from './validators/periksa-kata-stats.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface AdminPeriksaKataRoutesDeps {
  controller: AdminPeriksaKataController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

export function createAdminPeriksaKataRoutes(deps: AdminPeriksaKataRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use(
    '*',
    deps.authenticate,
    authorizeRole('root', 'admin', 'reviewer'),
    rateLimit({ points: 120, duration: 60 }),
  );

  const statsRoute = createRoute({
    method: 'get',
    path: '/stats',
    tags: ['Admin Periksa Kata'],
    summary: 'Ringkasan Periksa Kata - makna/lemma diverifikasi Voting Warga',
    request: { query: periksaKataStatsQuerySchema },
    responses: {
      200: { description: 'Statistik agregat', content: json(periksaKataStatsResponseSchema) },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Forbidden', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(
    statsRoute,
    (c) => deps.controller.getStats(c, c.req.valid('query').days) as never,
  );

  return routes;
}