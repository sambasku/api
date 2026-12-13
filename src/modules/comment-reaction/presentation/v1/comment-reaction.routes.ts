import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { CommentReactionController } from './comment-reaction.controller';
import {
  batchCommentReactionQuerySchema,
  batchCommentReactionResponseSchema,
  commentReactionParamsSchema,
  commentReactionSummaryResponseSchema,
  commentReactorListResponseSchema,
  listCommentReactorsQuerySchema,
  putCommentReactionBodySchema,
} from './validators/comment-reaction.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const batchSummariesRouteDef = createRoute({
  method: 'get',
  path: '/batch',
  tags: ['CommentReactions'],
  summary: 'Batch ringkasan reaksi komentar',
  request: { query: batchCommentReactionQuerySchema },
  responses: {
    200: {
      description: 'OK',
      content: json(batchCommentReactionResponseSchema),
    },
  },
});

const getSummaryRouteDef = createRoute({
  method: 'get',
  path: '/{targetType}/{id}',
  tags: ['CommentReactions'],
  summary: 'Ringkasan reaksi komentar',
  request: { params: commentReactionParamsSchema },
  responses: {
    200: {
      description: 'OK',
      content: json(commentReactionSummaryResponseSchema),
    },
    404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
  },
});

const putReactionRouteDef = createRoute({
  method: 'put',
  path: '/{targetType}/{id}',
  tags: ['CommentReactions'],
  summary: 'Set atau ganti reaksi komentar (login)',
  request: {
    params: commentReactionParamsSchema,
    body: { content: json(putCommentReactionBodySchema), required: true },
  },
  responses: {
    200: {
      description: 'OK',
      content: json(commentReactionSummaryResponseSchema),
    },
    401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
  },
});

const deleteReactionRouteDef = createRoute({
  method: 'delete',
  path: '/{targetType}/{id}',
  tags: ['CommentReactions'],
  summary: 'Hapus reaksi komentar (login)',
  request: { params: commentReactionParamsSchema },
  responses: {
    200: {
      description: 'OK',
      content: json(commentReactionSummaryResponseSchema),
    },
    401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
  },
});

const listReactorsRouteDef = createRoute({
  method: 'get',
  path: '/{targetType}/{id}/reactors',
  tags: ['CommentReactions'],
  summary: 'Daftar pengguna yang bereaksi (login)',
  request: {
    params: commentReactionParamsSchema,
    query: listCommentReactorsQuerySchema,
  },
  responses: {
    200: {
      description: 'OK',
      content: json(commentReactorListResponseSchema),
    },
    401: { description: 'Unauthorized', content: json(errorResponseSchema) },
    404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
  },
});

export function createCommentReactionRoutes(deps: {
  controller: CommentReactionController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  optionalAuthenticate?: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();

  routes.use('*', async (c, next) => {
    const path = c.req.path;
    const isReactors = path.includes('/reactors');
    const isPublicSummaryGet = c.req.method === 'GET' && !isReactors;
    if (isPublicSummaryGet && deps.optionalAuthenticate) {
      await deps.optionalAuthenticate(c, next);
      return;
    }
    if (isPublicSummaryGet) {
      await next();
      return;
    }
    await deps.authenticate(c, async () => {
      if (deps.requireLegalConsent) {
        await deps.requireLegalConsent(c, next);
        return;
      }
      await next();
    });
  });

  routes.openapi(batchSummariesRouteDef, (c) =>
    deps.controller.batchSummaries(c, c.req.valid('query')) as never,
  );
  routes.openapi(getSummaryRouteDef, (c) =>
    deps.controller.getSummary(c, c.req.valid('param')) as never,
  );
  routes.openapi(putReactionRouteDef, (c) =>
    deps.controller.putReaction(
      c,
      c.req.valid('param'),
      c.req.valid('json'),
    ) as never,
  );
  routes.openapi(deleteReactionRouteDef, (c) =>
    deps.controller.deleteReaction(c, c.req.valid('param')) as never,
  );
  routes.openapi(listReactorsRouteDef, (c) =>
    deps.controller.listReactors(
      c,
      c.req.valid('param'),
      c.req.valid('query'),
    ) as never,
  );

  return routes;
}
