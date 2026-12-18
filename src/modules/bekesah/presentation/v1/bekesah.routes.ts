import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { BekesahController } from './bekesah.controller';
import {
  bekesahCardResponseSchema,
  bekesahDeleteResponseSchema,
  bekesahIdParamsSchema,
  bekesahListQuerySchema,
  bekesahListResponseSchema,
  bekesahUsernameParamsSchema,
  createBekesahBodySchema,
} from './validators/bekesah.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface BekesahRoutesDeps {
  controller: BekesahController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  softAuth?: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/** Mount di `/api/v1/bekesah`. */
export function createBekesahRoutes(deps: BekesahRoutesDeps) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 100, duration: 60 }));

  routes.use('/', async (c, next) => {
    if (c.req.method === 'GET' || c.req.method === 'POST') {
      return deps.authenticate(c, next);
    }
    return next();
  });
  routes.use('/', async (c, next) => {
    if (c.req.method === 'POST' && deps.requireLegalConsent) {
      return deps.requireLegalConsent(c, next);
    }
    return next();
  });
  routes.use('/:id', async (c, next) => {
    if (c.req.method === 'GET' && deps.softAuth) return deps.softAuth(c, next);
    if (c.req.method === 'DELETE') return deps.authenticate(c, next);
    return next();
  });
  routes.use('/:id', async (c, next) => {
    if (c.req.method === 'DELETE' && deps.requireLegalConsent) {
      return deps.requireLegalConsent(c, next);
    }
    return next();
  });

  const createRouteDef = createRoute({
    method: 'post',
    path: '/',
    tags: ['Bekesah'],
    summary: 'Buat Bekesah',
    request: { body: { content: json(createBekesahBodySchema) } },
    responses: {
      201: { description: 'Bekesah terbit', content: json(bekesahCardResponseSchema) },
      400: { description: 'Isi tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      429: { description: 'Kuota 10 per jam', content: json(errorResponseSchema) },
    },
  });

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Bekesah'],
    summary: 'Feed Bekesah orang yang kamu ikuti',
    request: { query: bekesahListQuerySchema },
    responses: {
      200: { description: 'Daftar following', content: json(bekesahListResponseSchema) },
      400: { description: 'Kursor tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    },
  });

  const detailRoute = createRoute({
    method: 'get',
    path: '/:id',
    tags: ['Bekesah'],
    summary: 'Detail Bekesah published',
    request: { params: bekesahIdParamsSchema },
    responses: {
      200: { description: 'Detail', content: json(bekesahCardResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/:id',
    tags: ['Bekesah'],
    summary: 'Hapus Bekesah milik sendiri',
    request: { params: bekesahIdParamsSchema },
    responses: {
      200: { description: 'Dihapus', content: json(bekesahDeleteResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(createRouteDef, (c) =>
    deps.controller.create(c, c.req.valid('json')) as never,
  );
  routes.openapi(listRoute, (c) =>
    deps.controller.listFollowing(c, c.req.valid('query')) as never,
  );
  routes.openapi(detailRoute, (c) =>
    deps.controller.detail(c, c.req.valid('param').id) as never,
  );
  routes.openapi(deleteRoute, (c) =>
    deps.controller.remove(c, c.req.valid('param').id) as never,
  );

  return routes;
}

/** Mount di `/api/v1/users`. */
export function createUserBekesahRoutes(deps: BekesahRoutesDeps) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 100, duration: 60 }));
  routes.use('/:username/bekesah', async (c, next) => {
    if (c.req.method === 'GET' && deps.softAuth) return deps.softAuth(c, next);
    return next();
  });

  const listRoute = createRoute({
    method: 'get',
    path: '/:username/bekesah',
    tags: ['Bekesah', 'Users'],
    summary: 'Bekesah published milik pengguna',
    request: {
      params: bekesahUsernameParamsSchema,
      query: bekesahListQuerySchema,
    },
    responses: {
      200: { description: 'Daftar publik', content: json(bekesahListResponseSchema) },
      400: { description: 'Kursor tidak valid', content: json(errorResponseSchema) },
      404: { description: 'Pengguna tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) =>
    deps.controller.listByUser(
      c,
      c.req.valid('param').username,
      c.req.valid('query'),
    ) as never,
  );

  return routes;
}
