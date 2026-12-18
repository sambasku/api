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
  bekesahCommentDeleteResponseSchema,
  bekesahCommentListResponseSchema,
  bekesahCommentParamsSchema,
  bekesahCommentResponseSchema,
  bekesahDeleteResponseSchema,
  bekesahIdParamsSchema,
  bekesahListQuerySchema,
  bekesahListResponseSchema,
  bekesahReactionSummaryResponseSchema,
  bekesahRepostOkResponseSchema,
  bekesahUsernameParamsSchema,
  createBekesahBodySchema,
  createBekesahCommentBodySchema,
  putBekesahReactionBodySchema,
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

  const nestedWrite = (method: string) =>
    method === 'POST' || method === 'PUT' || method === 'DELETE';
  for (const sub of [
    '/:id/comments',
    '/:id/comments/:commentId',
    '/:id/reactions',
    '/:id/comments/:commentId/reactions',
    '/:id/repost',
  ] as const) {
    routes.use(sub, async (c, next) => {
      if (c.req.method === 'GET' && deps.softAuth) return deps.softAuth(c, next);
      if (!nestedWrite(c.req.method)) return next();
      return deps.authenticate(c, next);
    });
    routes.use(sub, async (c, next) => {
      if (!nestedWrite(c.req.method)) return next();
      if (deps.requireLegalConsent) return deps.requireLegalConsent(c, next);
      return next();
    });
  }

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
  const createCommentRoute = createRoute({
    method: 'post',
    path: '/{id}/comments',
    tags: ['Bekesah'],
    summary: 'Komentar teks polos, 1 tingkat',
    request: {
      params: bekesahIdParamsSchema,
      body: { content: json(createBekesahCommentBodySchema) },
    },
    responses: {
      201: { description: 'Komentar terbit', content: json(bekesahCommentResponseSchema) },
      400: { description: 'Isi tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Diblokir', content: json(errorResponseSchema) },
      404: { description: 'Bekesah tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const listCommentsRoute = createRoute({
    method: 'get',
    path: '/{id}/comments',
    tags: ['Bekesah'],
    summary: 'Daftar komentar published',
    request: { params: bekesahIdParamsSchema, query: bekesahListQuerySchema },
    responses: {
      200: { description: 'Daftar', content: json(bekesahCommentListResponseSchema) },
      404: { description: 'Bekesah tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const deleteCommentRoute = createRoute({
    method: 'delete',
    path: '/{id}/comments/{commentId}',
    tags: ['Bekesah'],
    summary: 'Hapus komentar milik sendiri',
    request: { params: bekesahCommentParamsSchema },
    responses: {
      200: { description: 'Dihapus', content: json(bekesahCommentDeleteResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Bukan penulis', content: json(errorResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const getReactionsRoute = createRoute({
    method: 'get',
    path: '/{id}/reactions',
    tags: ['Bekesah'],
    summary: 'Ringkasan reaksi emoji pada Bekesah',
    request: { params: bekesahIdParamsSchema },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const putReactionRoute = createRoute({
    method: 'put',
    path: '/{id}/reactions',
    tags: ['Bekesah'],
    summary: 'Set atau ganti reaksi emoji',
    request: {
      params: bekesahIdParamsSchema,
      body: { content: json(putBekesahReactionBodySchema) },
    },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Diblokir', content: json(errorResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const deleteReactionRoute = createRoute({
    method: 'delete',
    path: '/{id}/reactions',
    tags: ['Bekesah'],
    summary: 'Cabut reaksi',
    request: { params: bekesahIdParamsSchema },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    },
  });

  const getCommentReactionsRoute = createRoute({
    method: 'get',
    path: '/{id}/comments/{commentId}/reactions',
    tags: ['Bekesah'],
    summary: 'Ringkasan reaksi pada komentar',
    request: { params: bekesahCommentParamsSchema },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const putCommentReactionRoute = createRoute({
    method: 'put',
    path: '/{id}/comments/{commentId}/reactions',
    tags: ['Bekesah'],
    summary: 'Set atau ganti reaksi pada komentar',
    request: {
      params: bekesahCommentParamsSchema,
      body: { content: json(putBekesahReactionBodySchema) },
    },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Diblokir', content: json(errorResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const deleteCommentReactionRoute = createRoute({
    method: 'delete',
    path: '/{id}/comments/{commentId}/reactions',
    tags: ['Bekesah'],
    summary: 'Cabut reaksi komentar',
    request: { params: bekesahCommentParamsSchema },
    responses: {
      200: { description: 'Ringkasan', content: json(bekesahReactionSummaryResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    },
  });

  const repostRoute = createRoute({
    method: 'post',
    path: '/{id}/repost',
    tags: ['Bekesah'],
    summary: 'Repost polos (tidak makan kuota, depth 1)',
    request: { params: bekesahIdParamsSchema },
    responses: {
      201: { description: 'Repost terbit', content: json(bekesahCardResponseSchema) },
      400: { description: 'Sudah berupa repost', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Milik sendiri atau diblokir', content: json(errorResponseSchema) },
      404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
      409: { description: 'Sudah merepost', content: json(errorResponseSchema) },
    },
  });

  const unrepostRoute = createRoute({
    method: 'delete',
    path: '/{id}/repost',
    tags: ['Bekesah'],
    summary: 'Batalkan repost polos',
    request: { params: bekesahIdParamsSchema },
    responses: {
      200: { description: 'Dibatalkan', content: json(bekesahRepostOkResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Repost tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(deleteRoute, (c) =>
    deps.controller.remove(c, c.req.valid('param').id) as never,
  );
  routes.openapi(createCommentRoute, (c) =>
    deps.controller.createComment(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );
  routes.openapi(listCommentsRoute, (c) =>
    deps.controller.listComments(c, c.req.valid('param').id, c.req.valid('query')) as never,
  );
  routes.openapi(deleteCommentRoute, (c) =>
    deps.controller.deleteComment(
      c,
      c.req.valid('param').id,
      c.req.valid('param').commentId,
    ) as never,
  );
  routes.openapi(getReactionsRoute, (c) =>
    deps.controller.reactions(c, c.req.valid('param').id) as never,
  );
  routes.openapi(putReactionRoute, (c) =>
    deps.controller.putReaction(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );
  routes.openapi(deleteReactionRoute, (c) =>
    deps.controller.removeReaction(c, c.req.valid('param').id) as never,
  );
  routes.openapi(getCommentReactionsRoute, (c) =>
    deps.controller.reactions(
      c,
      c.req.valid('param').id,
      c.req.valid('param').commentId,
    ) as never,
  );
  routes.openapi(putCommentReactionRoute, (c) =>
    deps.controller.putReaction(
      c,
      c.req.valid('param').id,
      c.req.valid('json'),
      c.req.valid('param').commentId,
    ) as never,
  );
  routes.openapi(deleteCommentReactionRoute, (c) =>
    deps.controller.removeReaction(
      c,
      c.req.valid('param').id,
      c.req.valid('param').commentId,
    ) as never,
  );
  routes.openapi(repostRoute, (c) =>
    deps.controller.repost(c, c.req.valid('param').id) as never,
  );
  routes.openapi(unrepostRoute, (c) =>
    deps.controller.unrepost(c, c.req.valid('param').id) as never,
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
