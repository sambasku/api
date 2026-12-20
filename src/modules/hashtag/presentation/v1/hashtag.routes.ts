import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { HashtagController } from './hashtag.controller';
import {
  hashtagTagParamSchema,
  hashtagTimelineQuerySchema,
  hashtagTimelineResponseSchema,
  hashtagTrendingQuerySchema,
  hashtagTrendingResponseSchema,
} from './validators/hashtag.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface HashtagRoutesDeps {
  controller: HashtagController;
  softAuth?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/**
 * GET /api/v1/hashtags/trending - Sedang dibicarakan
 * GET /api/v1/hashtags/:tag/timeline - timeline tag
 * Soft auth untuk filter block/mute di timeline.
 */
export function createHashtagRoutes(deps: HashtagRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use('*', rateLimit({ points: 100, duration: 60 }));

  if (deps.softAuth) {
    routes.use('*', deps.softAuth);
  }

  // Static `/trending` sebelum `/{tag}/…` supaya tidak tertangkap sebagai tag.
  const trendingRoute = createRoute({
    method: 'get',
    path: '/trending',
    tags: ['Hashtags'],
    summary: 'Sedang dibicarakan - snapshot hashtag trending (#508)',
    request: {
      query: hashtagTrendingQuerySchema,
    },
    responses: {
      200: {
        description: 'Top tag generation aktif (kosong → items [])',
        content: json(hashtagTrendingResponseSchema),
      },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(trendingRoute, (c) =>
    deps.controller.listTrending(c, c.req.valid('query')) as never,
  );

  const timelineRoute = createRoute({
    method: 'get',
    path: '/{tag}/timeline',
    tags: ['Hashtags'],
    summary: 'Timeline konten bertag (#508)',
    request: {
      params: hashtagTagParamSchema,
      query: hashtagTimelineQuerySchema,
    },
    responses: {
      200: {
        description: 'Halaman timeline tag',
        content: json(hashtagTimelineResponseSchema),
      },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(timelineRoute, (c) =>
    deps.controller.listTimeline(
      c,
      c.req.valid('param').tag,
      c.req.valid('query'),
    ) as never,
  );

  return routes;
}
