import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { UserFollowController } from './user-follow.controller';
import {
  followListQuerySchema,
  followListResponseSchema,
  followMutationResponseSchema,
  followUsernameParamsSchema,
  unfollowResponseSchema,
  updateFollowNotifyBodySchema,
  updateFollowNotifyResponseSchema,
} from './validators/user-follow.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface UserFollowRoutesDeps {
  controller: UserFollowController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/** Mount di `/api/v1/users`. */
export function createUserFollowRoutes(deps: UserFollowRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use('*', rateLimit({ points: 100, duration: 60 }));
  routes.use(
    '/:username/follow',
    deps.authenticate,
    ...(deps.requireLegalConsent ? [deps.requireLegalConsent] : []),
  );

  const followRoute = createRoute({
    method: 'post',
    path: '/:username/follow',
    tags: ['Users', 'Follows'],
    summary: 'Ikuti pengguna',
    request: { params: followUsernameParamsSchema },
    responses: {
      201: { description: 'Mulai mengikuti', content: json(followMutationResponseSchema) },
      200: {
        description: 'Sudah mengikuti',
        content: json(followMutationResponseSchema),
      },
      400: { description: 'Tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      403: { description: 'Diblokir', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const unfollowRoute = createRoute({
    method: 'delete',
    path: '/:username/follow',
    tags: ['Users', 'Follows'],
    summary: 'Berhenti mengikuti (idempotent)',
    request: { params: followUsernameParamsSchema },
    responses: {
      200: { description: 'Berhenti mengikuti', content: json(unfollowResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const notifyRoute = createRoute({
    method: 'patch',
    path: '/:username/follow',
    tags: ['Users', 'Follows'],
    summary: 'Ubah notifikasi bekesah untuk pengguna yang diikuti',
    request: {
      params: followUsernameParamsSchema,
      body: { content: json(updateFollowNotifyBodySchema) },
    },
    responses: {
      200: { description: 'Notifikasi diperbarui', content: json(updateFollowNotifyResponseSchema) },
      400: { description: 'Tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Belum mengikuti atau user tidak ada', content: json(errorResponseSchema) },
    },
  });

  const followingRoute = createRoute({
    method: 'get',
    path: '/:username/following',
    tags: ['Users', 'Follows'],
    summary: 'Daftar pengguna yang diikuti',
    request: { params: followUsernameParamsSchema, query: followListQuerySchema },
    responses: {
      200: { description: 'Daftar following', content: json(followListResponseSchema) },
      400: { description: 'Kursor tidak valid', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const followersRoute = createRoute({
    method: 'get',
    path: '/:username/followers',
    tags: ['Users', 'Follows'],
    summary: 'Daftar pengikut',
    request: { params: followUsernameParamsSchema, query: followListQuerySchema },
    responses: {
      200: { description: 'Daftar followers', content: json(followListResponseSchema) },
      400: { description: 'Kursor tidak valid', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(followRoute, (c) =>
    deps.controller.follow(c, c.req.valid('param').username) as never,
  );
  routes.openapi(unfollowRoute, (c) =>
    deps.controller.unfollow(c, c.req.valid('param').username) as never,
  );
  routes.openapi(notifyRoute, (c) =>
    deps.controller.updateNotify(
      c,
      c.req.valid('param').username,
      c.req.valid('json'),
    ) as never,
  );
  routes.openapi(followingRoute, (c) =>
    deps.controller.following(
      c,
      c.req.valid('param').username,
      c.req.valid('query'),
    ) as never,
  );
  routes.openapi(followersRoute, (c) =>
    deps.controller.followers(
      c,
      c.req.valid('param').username,
      c.req.valid('query'),
    ) as never,
  );

  return routes;
}
