import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { StatisticsController } from './statistics.controller';
import {
  adminStatisticItemResponseSchema,
  adminStatisticListResponseSchema,
  createProviderBodySchema,
  createStatisticBodySchema,
  providerIdParamSchema,
  providerItemResponseSchema,
  providerListResponseSchema,
  setEnabledBodySchema,
  statisticDetailQuerySchema,
  statisticDetailResponseSchema,
  statisticIdParamSchema,
  statisticListQuerySchema,
  statisticListResponseSchema,
  statisticSlugParamSchema,
  updateProviderBodySchema,
  updateStatisticBodySchema,
} from './validators/statistics.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export function createPublicStatisticsRoutes(deps: { controller: StatisticsController }) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 60, duration: 60 }));

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Statistics'],
    summary: 'Daftar statistik enabled (publik, tanpa rows, berhalaman + cari)',
    request: { query: statisticListQuerySchema },
    responses: {
      200: { description: 'Daftar master', content: json(statisticListResponseSchema) },
    },
  });

  const getRoute = createRoute({
    method: 'get',
    path: '/{slug}',
    tags: ['Statistics'],
    summary: 'Detail statistik + rows sumber (consumer)',
    request: {
      params: statisticSlugParamSchema,
      query: statisticDetailQuerySchema,
    },
    responses: {
      200: {
        description: 'Payload chart atau enabled=false + reason',
        content: json(statisticDetailResponseSchema),
      },
      404: { description: 'Slug tidak ada', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) => deps.controller.listPublic(c, c.req.valid('query')) as never);
  routes.openapi(getRoute, (c) =>
    deps.controller.getBySlug(
      c,
      c.req.valid('param').slug,
      c.req.valid('query'),
    ) as never,
  );
  return routes;
}

export function createAdminStatisticsRoutes(deps: {
  controller: StatisticsController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 60, duration: 60 }));
  routes.use('*', deps.authenticate, authorizeRole('root', 'admin'));

  const listProvidersRoute = createRoute({
    method: 'get',
    path: '/providers',
    tags: ['Admin Statistics'],
    summary: 'List data providers',
    responses: {
      200: { description: 'Daftar provider', content: json(providerListResponseSchema) },
    },
  });

  const createProviderRoute = createRoute({
    method: 'post',
    path: '/providers',
    tags: ['Admin Statistics'],
    summary: 'Buat data provider',
    request: { body: { content: { 'application/json': { schema: createProviderBodySchema } } } },
    responses: {
      200: { description: 'Provider dibuat', content: json(providerItemResponseSchema) },
      400: { description: 'Body tidak valid', content: json(errorResponseSchema) },
    },
  });

  const updateProviderRoute = createRoute({
    method: 'patch',
    path: '/providers/{id}',
    tags: ['Admin Statistics'],
    summary: 'Edit data provider',
    request: {
      params: providerIdParamSchema,
      body: { content: { 'application/json': { schema: updateProviderBodySchema } } },
    },
    responses: {
      200: { description: 'Provider diperbarui', content: json(providerItemResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Admin Statistics'],
    summary: 'List semua master statistik',
    responses: {
      200: { description: 'Daftar master', content: json(adminStatisticListResponseSchema) },
    },
  });

  const createRouteDef = createRoute({
    method: 'post',
    path: '/',
    tags: ['Admin Statistics'],
    summary: 'Buat master statistik (tempel ast_json)',
    request: { body: { content: { 'application/json': { schema: createStatisticBodySchema } } } },
    responses: {
      200: { description: 'Master dibuat', content: json(adminStatisticItemResponseSchema) },
      400: { description: 'Body / AST tidak valid', content: json(errorResponseSchema) },
      409: { description: 'Slug bentrok', content: json(errorResponseSchema) },
    },
  });

  const updateRoute = createRoute({
    method: 'patch',
    path: '/{id}',
    tags: ['Admin Statistics'],
    summary: 'Edit master statistik',
    request: {
      params: statisticIdParamSchema,
      body: { content: { 'application/json': { schema: updateStatisticBodySchema } } },
    },
    responses: {
      200: { description: 'Master diperbarui', content: json(adminStatisticItemResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const enabledRoute = createRoute({
    method: 'patch',
    path: '/{id}/enabled',
    tags: ['Admin Statistics'],
    summary: 'Saklar enabled master',
    request: {
      params: statisticIdParamSchema,
      body: { content: { 'application/json': { schema: setEnabledBodySchema } } },
    },
    responses: {
      200: { description: 'Saklar diubah', content: json(adminStatisticItemResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listProvidersRoute, (c) => deps.controller.listProviders(c) as never);
  routes.openapi(createProviderRoute, (c) =>
    deps.controller.createProvider(c, c.req.valid('json')) as never,
  );
  routes.openapi(updateProviderRoute, (c) =>
    deps.controller.updateProvider(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );
  routes.openapi(listRoute, (c) => deps.controller.listAdmin(c) as never);
  routes.openapi(createRouteDef, (c) =>
    deps.controller.createStatistic(c, c.req.valid('json')) as never,
  );
  routes.openapi(updateRoute, (c) =>
    deps.controller.updateStatistic(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );
  routes.openapi(enabledRoute, (c) =>
    deps.controller.setEnabled(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );
  return routes;
}
