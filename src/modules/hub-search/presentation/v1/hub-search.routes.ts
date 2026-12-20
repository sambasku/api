import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { HubSearchController } from './hub-search.controller';
import {
  hubSearchQuerySchema,
  hubSearchResponseSchema,
} from './validators/hub-search.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface HubSearchRoutesDeps {
  controller: HubSearchController;
  softAuth?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/** GET /api/v1/search - agregator hub (#518). */
export function createHubSearchRoutes(deps: HubSearchRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use('*', rateLimit({ points: 100, duration: 60 }));

  if (deps.softAuth) {
    routes.use('*', deps.softAuth);
  }

  const searchRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Search'],
    summary: 'Hub search agregator (#518)',
    request: {
      query: hubSearchQuerySchema,
    },
    responses: {
      200: {
        description: 'Hasil campuran per kind',
        content: json(hubSearchResponseSchema),
      },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(searchRoute, (c) =>
    deps.controller.search(c, c.req.valid('query')) as never,
  );

  return routes;
}
