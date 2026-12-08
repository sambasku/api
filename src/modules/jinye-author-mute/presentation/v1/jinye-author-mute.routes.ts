import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { JinyeAuthorMuteController } from './jinye-author-mute.controller';
import {
  jinyeAuthorMuteListResponseSchema,
  jinyeAuthorMuteMutationResponseSchema,
  listMyJinyeMutesQuerySchema,
  muteJinyeAuthorBodySchema,
  mutedUserIdParamSchema,
} from './validators/jinye-author-mute.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface JinyeAuthorMuteRoutesDeps {
  controller: JinyeAuthorMuteController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/** Mount di `/api/v1/users/me/jinye-mutes`. */
export function createJinyeAuthorMuteRoutes(deps: JinyeAuthorMuteRoutesDeps) {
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
        return `jinye-author-mute:${user?.user_id ?? 'unknown'}`;
      },
    }),
  );

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Users', 'JinyeMutes'],
    summary: 'Daftar author Jinye yang kamu bisukan',
    request: { query: listMyJinyeMutesQuerySchema },
    responses: {
      200: {
        description: 'Daftar mute',
        content: json(jinyeAuthorMuteListResponseSchema),
      },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    },
  });

  const muteRoute = createRoute({
    method: 'post',
    path: '/',
    tags: ['Users', 'JinyeMutes'],
    summary: 'Bisukan Jinye author (satu arah)',
    request: { body: { content: json(muteJinyeAuthorBodySchema) } },
    responses: {
      201: {
        description: 'Dibisukan',
        content: json(jinyeAuthorMuteMutationResponseSchema),
      },
      200: {
        description: 'Sudah dibisukan (silent dup)',
        content: json(jinyeAuthorMuteMutationResponseSchema),
      },
      400: { description: 'Tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const unmuteRoute = createRoute({
    method: 'delete',
    path: '/{userId}',
    tags: ['Users', 'JinyeMutes'],
    summary: 'Buka bisu Jinye author',
    request: { params: mutedUserIdParamSchema },
    responses: {
      200: {
        description: 'Bisu dibuka',
        content: json(
          z.object({
            success: z.literal(true),
            data: z.object({ user_id: z.string() }),
          }),
        ),
      },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Mute tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) =>
    deps.controller.list(c, c.req.valid('query')) as never,
  );
  routes.openapi(muteRoute, (c) =>
    deps.controller.mute(c, c.req.valid('json')) as never,
  );
  routes.openapi(unmuteRoute, (c) =>
    deps.controller.unmute(c, c.req.valid('param').userId) as never,
  );

  return routes;
}
