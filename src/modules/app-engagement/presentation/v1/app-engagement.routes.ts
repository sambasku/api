import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import type { z } from 'zod';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import {
  clientIpKey,
  normalizedDeviceId,
  rateLimit,
} from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { AppEngagementController } from './app-engagement.controller';
import {
  appEngagementDaysQuerySchema,
  engagementStatsResponseSchema,
  recordAppSessionBodySchema,
  recordAppSessionResponseSchema,
  topUsersQuerySchema,
  topUsersResponseSchema,
} from './validators/app-engagement.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const sessionUserLimit = rateLimit({
  points: 60,
  duration: 3600,
  keyFn: (c) => {
    const uid = c.get('user')?.user_id;
    return uid ? `app-sess:user:${uid}` : '';
  },
});
const sessionIpLimit = rateLimit({
  points: 120,
  duration: 3600,
  keyFn: (c) => `app-sess:ip:${clientIpKey(c)}`,
});
const sessionDeviceLimit = rateLimit({
  points: 60,
  duration: 3600,
  keyFn: (c) => {
    const d = normalizedDeviceId(c);
    return d ? `app-sess:dev:${d}` : '';
  },
});

/** POST /api/v1/app-engagement/sessions — ingest sesi foreground dari app. */
export function createAppEngagementPublicRoutes(deps: {
  controller: AppEngagementController;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();

  routes.use('/sessions', deps.optionalAuthenticate);
  routes.use('/sessions', async (c, next) => {
    if (c.get('user')?.user_id) return sessionUserLimit(c, next);
    return next();
  });
  routes.use('/sessions', async (c, next) => {
    if (c.get('user')?.user_id) return next();
    return sessionIpLimit(c, next);
  });
  routes.use('/sessions', async (c, next) => {
    if (c.get('user')?.user_id) return next();
    return sessionDeviceLimit(c, next);
  });

  const postRoute = createRoute({
    method: 'post',
    path: '/sessions',
    tags: ['App Engagement'],
    summary: 'Catat satu sesi pemakaian app (login atau tamu via X-Device-Id)',
    request: { body: { content: json(recordAppSessionBodySchema) } },
    responses: {
      200: { description: 'Sesi tersimpan', content: json(recordAppSessionResponseSchema) },
      400: { description: 'Validasi gagal', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(
    postRoute,
    (c) => deps.controller.recordSession(c, c.req.valid('json')) as never,
  );

  return routes;
}

export function createAdminAppEngagementRoutes(deps: {
  controller: AppEngagementController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use(
    '*',
    deps.authenticate,
    authorizeRole('admin', 'root'),
    rateLimit({ points: 120, duration: 60 }),
  );

  const statsRoute = createRoute({
    method: 'get',
    path: '/stats',
    tags: ['App Engagement', 'Admin'],
    summary: 'Statistik pemakaian app internal (WIB): DAU harian, retention, jam sibuk',
    request: { query: appEngagementDaysQuerySchema },
    responses: {
      200: { description: 'Statistik', content: json(engagementStatsResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Forbidden', content: json(errorResponseSchema) },
    },
  });

  const topRoute = createRoute({
    method: 'get',
    path: '/top-users',
    tags: ['App Engagement', 'Admin'],
    summary: 'Pengguna login paling aktif membuka app (bukan guest)',
    request: { query: topUsersQuerySchema },
    responses: {
      200: { description: 'Daftar top user', content: json(topUsersResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Forbidden', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(
    statsRoute,
    (c) => deps.controller.stats(c, c.req.valid('query').days) as never,
  );
  routes.openapi(
    topRoute,
    (c) => {
      const q = c.req.valid('query');
      return deps.controller.topUsers(c, q.days, q.sort, q.limit) as never;
    },
  );

  return routes;
}