import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import { viewerKey } from '@/shared/http/viewer-key';
import type { AppVariables } from '@/shared/types';
import type { PetakateController } from './petakate.controller';
import { petakateGuessBodySchema } from './validators/petakate.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const okUnknown = z.object({ success: z.literal(true), data: z.unknown() });

export function createPublicPetakateRoutes(deps: {
  controller: PetakateController;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 120, duration: 60 }));
  routes.use('*', deps.optionalAuthenticate);

  const guessRoute = createRoute({
    method: 'post',
    path: '/guess',
    tags: ['Petakate'],
    summary: 'Kirim tebakan Petakate',
    request: {
      body: {
        content: { 'application/json': { schema: petakateGuessBodySchema } },
      },
    },
    responses: {
      200: { description: 'Hasil tebakan', content: json(okUnknown) },
      409: {
        description: 'Puzzle sudah selesai',
        content: json(errorResponseSchema),
      },
      410: {
        description: 'Puzzle tidak aktif',
        content: json(errorResponseSchema),
      },
      429: {
        description: 'Terlalu sering',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.use(
    '/guess',
    rateLimit({
      points: 30,
      duration: 60,
      keyFn: (c) => viewerKey(c),
    }),
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/today',
      tags: ['Petakate'],
      summary: 'Puzzle harian Petakate',
      responses: {
        200: { description: 'Puzzle hari ini', content: json(okUnknown) },
      },
    }),
    (c) => deps.controller.getToday(c) as never,
  );

  routes.openapi(
    createRoute({
      method: 'get',
      path: '/practice',
      tags: ['Petakate'],
      summary: 'Puzzle latihan acak',
      responses: {
        200: { description: 'Puzzle latihan', content: json(okUnknown) },
      },
    }),
    (c) => deps.controller.getPractice(c) as never,
  );

  routes.openapi(guessRoute, (c) =>
    deps.controller.submitGuess(c, c.req.valid('json')) as never,
  );

  return routes;
}