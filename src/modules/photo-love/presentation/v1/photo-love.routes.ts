import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { PhotoLoveController } from './photo-love.controller';
import {
  photoLoveCountsQuerySchema,
  photoLoveParamsSchema,
  photoLoveStateSchema,
} from './validators/photo-love.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const stateSchema = z.object({
  success: z.literal(true),
  data: photoLoveStateSchema,
});

const countsSchema = z.object({
  success: z.literal(true),
  data: z.object({
    counts: z.record(z.string(), z.number().int()),
    loved_by_me: z.record(z.string(), z.boolean()),
  }),
});

/** Love foto UGC: `/api/v1/photos/...`. */
export function createPublicPhotoLoveRoutes(deps: {
  controller: PhotoLoveController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 120, duration: 60 }));

  const getRoute = createRoute({
    method: 'get',
    path: '/:kind/:ref/love',
    tags: ['Photo Love'],
    summary: 'Status love satu foto',
    request: { params: photoLoveParamsSchema },
    responses: {
      200: { description: 'Count + loved_by_me', content: json(stateSchema) },
      404: { description: 'Foto tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const putRoute = createRoute({
    method: 'put',
    path: '/:kind/:ref/love',
    tags: ['Photo Love'],
    summary: 'Love foto (login, idempotent)',
    request: { params: photoLoveParamsSchema },
    responses: {
      200: { description: 'Loved', content: json(stateSchema) },
      401: { description: 'Tidak terautentikasi', content: json(errorResponseSchema) },
      404: { description: 'Foto tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/:kind/:ref/love',
    tags: ['Photo Love'],
    summary: 'Unlove foto (login)',
    request: { params: photoLoveParamsSchema },
    responses: {
      200: { description: 'Unloved', content: json(stateSchema) },
      401: { description: 'Tidak terautentikasi', content: json(errorResponseSchema) },
      404: { description: 'Foto tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const countsRoute = createRoute({
    method: 'get',
    path: '/love-counts',
    tags: ['Photo Love'],
    summary: 'Batch count love per foto',
    request: { query: photoLoveCountsQuerySchema },
    responses: {
      200: { description: 'Peta ref -> count (+ loved_by_me)', content: json(countsSchema) },
    },
  });

  routes.use('/love-counts', deps.optionalAuthenticate);
  routes.use('/:kind/:ref/love', deps.optionalAuthenticate);

  routes.openapi(countsRoute, (c) => deps.controller.loveCounts(c) as never);
  routes.openapi(getRoute, (c) => deps.controller.getLove(c) as never);
  routes.openapi(putRoute, (c) => deps.controller.putLove(c) as never);
  routes.openapi(deleteRoute, (c) => deps.controller.deleteLove(c) as never);
  return routes;
}
