import type { MiddlewareHandler } from 'hono';
import { createRoute, z } from '@hono/zod-openapi';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import {
  errorResponseSchema,
  okNullResponseSchema,
} from '@/shared/openapi/error-response.schema';
import { entityCommentEditHistoryResponseSchema } from '@/shared/comment/entity-comment-response.schema';
import type { AppVariables } from '@/shared/types';
import type { WelcomeCommentController } from './welcome-comment.controller';
import {
  createWelcomeCommentBodySchema,
  updateWelcomeCommentBodySchema,
  welcomeCommentIdParamSchema,
  welcomeCommentResponseSchema,
  welcomeCommentsQuerySchema,
  welcomeUsernameParamsSchema,
} from './validators/welcome-comment.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const commentListSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(welcomeCommentResponseSchema),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

const commentItemSchema = z.object({
  success: z.literal(true),
  data: welcomeCommentResponseSchema,
});

export function createPublicWelcomeCommentRoutes(deps: {
  controller: WelcomeCommentController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 120, duration: 60 }));

  const listRoute = createRoute({
    method: 'get',
    path: '/:username/welcome/comments',
    tags: ['Welcome Comments'],
    summary: 'List sapaan welcome (publik)',
    request: {
      params: welcomeUsernameParamsSchema,
      query: welcomeCommentsQuerySchema,
    },
    responses: {
      200: { description: 'Daftar sapaan', content: json(commentListSchema) },
      404: {
        description: 'User tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  const createRoute_ = createRoute({
    method: 'post',
    path: '/:username/welcome/comments',
    tags: ['Welcome Comments'],
    summary: 'Kirim sapaan welcome (login)',
    request: {
      params: welcomeUsernameParamsSchema,
      body: { content: json(createWelcomeCommentBodySchema) },
    },
    responses: {
      201: { description: 'Sapaan dibuat', content: json(commentItemSchema) },
      401: {
        description: 'Tidak terautentikasi',
        content: json(errorResponseSchema),
      },
      404: {
        description: 'User tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  const updateRoute_ = createRoute({
    method: 'patch',
    path: '/welcome/comments/:id',
    tags: ['Welcome Comments'],
    summary: 'Edit sapaan (penulis sendiri)',
    request: {
      params: welcomeCommentIdParamSchema,
      body: { content: json(updateWelcomeCommentBodySchema) },
    },
    responses: {
      200: {
        description: 'Sapaan diperbarui',
        content: json(commentItemSchema),
      },
      401: {
        description: 'Tidak terautentikasi',
        content: json(errorResponseSchema),
      },
      404: {
        description: 'Sapaan tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  const deleteRoute_ = createRoute({
    method: 'delete',
    path: '/welcome/comments/:id',
    tags: ['Welcome Comments'],
    summary: 'Hapus sapaan (penulis sendiri)',
    request: { params: welcomeCommentIdParamSchema },
    responses: {
      200: { description: 'Terhapus', content: json(okNullResponseSchema) },
      401: {
        description: 'Tidak terautentikasi',
        content: json(errorResponseSchema),
      },
      404: {
        description: 'Sapaan tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  const editHistoryRoute = createRoute({
    method: 'get',
    path: '/welcome/comments/:id/edit-history',
    tags: ['Welcome Comments'],
    summary: 'Riwayat sunting sapaan',
    request: { params: welcomeCommentIdParamSchema },
    responses: {
      200: {
        description: 'Riwayat',
        content: json(entityCommentEditHistoryResponseSchema),
      },
      404: {
        description: 'Sapaan tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.use('/:username/welcome/comments', deps.optionalAuthenticate);
  routes.on('post', '/:username/welcome/comments', deps.authenticate);
  routes.use('/welcome/comments/:id', deps.authenticate);
  routes.use('/welcome/comments/:id/edit-history', deps.optionalAuthenticate);

  routes.openapi(listRoute, (c) =>
    deps.controller.listComments(
      c,
      c.req.valid('param').username,
      c.req.valid('query'),
    ) as never,
  );
  routes.openapi(createRoute_, (c) =>
    deps.controller.createComment(
      c,
      c.req.valid('param').username,
      c.req.valid('json'),
    ) as never,
  );
  routes.openapi(updateRoute_, (c) =>
    deps.controller.updateComment(
      c,
      c.req.valid('param').id,
      c.req.valid('json'),
    ) as never,
  );
  routes.openapi(deleteRoute_, (c) =>
    deps.controller.deleteComment(c, c.req.valid('param').id) as never,
  );
  routes.openapi(editHistoryRoute, (c) =>
    deps.controller.getCommentEditHistory(c, c.req.valid('param').id) as never,
  );

  return routes;
}

export function createAdminWelcomeCommentRoutes(deps: {
  controller: WelcomeCommentController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 60, duration: 60 }));
  routes.use(
    '*',
    deps.authenticate,
    authorizeRole('root', 'admin', 'reviewer'),
  );

  const takedownRoute = createRoute({
    method: 'post',
    path: '/welcome/comments/:id/takedown',
    tags: ['Welcome Comments'],
    summary: 'Takedown sapaan (admin)',
    request: { params: welcomeCommentIdParamSchema },
    responses: {
      200: { description: 'Ditakedown', content: json(okNullResponseSchema) },
      404: {
        description: 'Sapaan tidak ditemukan',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.openapi(takedownRoute, (c) =>
    deps.controller.takedownComment(c, c.req.valid('param').id) as never,
  );

  return routes;
}
