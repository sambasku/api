import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import type { BejanjangLokController } from './bejanjang-lok.controller';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const ticketResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    ticket: z.string(),
    relay_url: z.string(),
    expires_in: z.number().int().positive(),
  }),
});

export interface BejanjangLokRoutesDeps {
  controller: BejanjangLokController;
  optionalAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

export function createBejanjangLokRoutes(deps: BejanjangLokRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use('*', rateLimit({ points: 20, duration: 60 }));
  routes.use('*', deps.optionalAuthenticate);

  const ticketRoute = createRoute({
    method: 'post',
    path: '/ticket',
    tags: ['Bejanjang Lok'],
    summary: 'Tiket masuk kota online. Login opsional.',
    responses: {
      200: {
        description: 'Tiket + URL relay',
        content: json(ticketResponseSchema),
      },
      401: {
        description: 'Bearer ada tapi tidak valid',
        content: json(errorResponseSchema),
      },
      503: {
        description: 'Relay belum dikonfigurasi',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.openapi(ticketRoute, (c) => deps.controller.ticket(c) as never);
  return routes;
}
