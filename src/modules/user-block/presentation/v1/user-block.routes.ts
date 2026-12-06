import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { UserBlockController } from './user-block.controller';
import {
  blockUserBodySchema,
  blockedUserIdParamSchema,
  listMyBlocksQuerySchema,
  userBlockListResponseSchema,
  userBlockMutationResponseSchema,
} from './validators/user-block.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface UserBlockRoutesDeps {
  controller: UserBlockController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/** Mount di `/api/v1/users/me/blocks`. */
export function createUserBlockRoutes(deps: UserBlockRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use(
    '*',
    deps.authenticate,
    ...(deps.requireLegalConsent ? [deps.requireLegalConsent] : []),
    rateLimit({
      points: 60,
      duration: 60,
      keyFn: (c) => {
        const user = (c.get('user') as AuthUser | undefined) ?? null;
        return `user-block:${user?.user_id ?? 'unknown'}`;
      },
    }),
  );

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Users', 'Blocks'],
    summary: 'Daftar pengguna yang kamu blokir',
    request: { query: listMyBlocksQuerySchema },
    responses: {
      200: { description: 'Daftar blokir', content: json(userBlockListResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    },
  });

  const blockRoute = createRoute({
    method: 'post',
    path: '/',
    tags: ['Users', 'Blocks'],
    summary: 'Blokir pengguna (satu arah)',
    request: { body: { content: json(blockUserBodySchema) } },
    responses: {
      201: { description: 'Diblokir', content: json(userBlockMutationResponseSchema) },
      200: {
        description: 'Sudah diblokir (silent dup)',
        content: json(userBlockMutationResponseSchema),
      },
      400: { description: 'Tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const unblockRoute = createRoute({
    method: 'delete',
    path: '/{userId}',
    tags: ['Users', 'Blocks'],
    summary: 'Buka blokir pengguna',
    request: { params: blockedUserIdParamSchema },
    responses: {
      200: {
        description: 'Blokir dibuka',
        content: json(
          z.object({
            success: z.literal(true),
            data: z.object({ user_id: z.string() }),
          }),
        ),
      },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Blokir tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) =>
    deps.controller.list(c, c.req.valid('query')) as never,
  );
  routes.openapi(blockRoute, (c) =>
    deps.controller.block(c, c.req.valid('json')) as never,
  );
  routes.openapi(unblockRoute, (c) =>
    deps.controller.unblock(c, c.req.valid('param').userId) as never,
  );

  return routes;
}
