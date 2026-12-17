import { createRoute, z } from '@hono/zod-openapi';
import type { MiddlewareHandler } from 'hono';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { StatisticViewsController } from './statistic-views.controller';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

/** POST /api/v1/statistics/:slug/view - publik, soft auth. */
export function createPublicStatisticViewsRoutes(deps: {
  controller: StatisticViewsController;
  softAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 100, duration: 60 }));
  routes.use('*', deps.softAuthenticate);

  const route = createRoute({
    method: 'post',
    path: '/:slug/view',
    tags: ['Statistics'],
    summary: 'Catat view statistik (unik per pembaca per hari WIB + total buka)',
    request: { params: z.object({ slug: z.string().trim().min(1).max(120) }) },
    responses: {
      200: {
        description: 'View tercatat (slug tak dikenal/disabled = no-op)',
        content: json(z.object({ success: z.literal(true), data: z.null() })),
      },
      400: { description: 'Param tidak valid', content: json(errorResponseSchema) },
    },
  });
  routes.openapi(route, (c) =>
    deps.controller.recordViewBySlug(c, c.req.valid('param').slug) as never,
  );
  return routes;
}

/** GET /api/v1/admin/statistics/views/daily - root/admin/reviewer. */
export function createAdminStatisticViewsRoutes(deps: {
  controller: StatisticViewsController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('/views/daily', deps.authenticate, authorizeRole('root', 'admin', 'reviewer'));

  const route = createRoute({
    method: 'get',
    path: '/views/daily',
    tags: ['Statistics', 'Admin'],
    summary: 'Tren harian + ranking view per statistik (analitik Console)',
    request: {
      query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }),
    },
    responses: {
      200: {
        description: 'Laporan view',
        content: json(z.object({ success: z.literal(true) }).passthrough()),
      },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Forbidden', content: json(errorResponseSchema) },
    },
  });
  routes.openapi(route, (c) =>
    deps.controller.listDaily(c, c.req.valid('query').days) as never,
  );
  return routes;
}
