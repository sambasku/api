import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema, okNullResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import { NotFoundError } from '@/shared/errors/app-error';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const listReportsQuerySchema = z.object({
  status: z.enum(['open', 'resolved', 'dismissed']).optional(),
});

const reportIdParamSchema = z.object({
  id: z.string().min(1),
});

const resolveReportBodySchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
  resolution: z.string().trim().min(3).max(500),
  resolution_note: z.string().trim().max(1000).nullable().optional(),
});

const culinaryReportSchema = z.object({
  id: z.string(),
  target_type: z.enum(['cuisine', 'place']),
  target_id: z.string(),
  target_slug: z.string().nullable().optional(),
  target_name: z.string().nullable().optional(),
  reason_code: z.string(),
  note: z.string().nullable(),
  status: z.enum(['open', 'resolved', 'dismissed']),
  resolution: z.string().nullable(),
  resolution_note: z.string().nullable(),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
});

const okListSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(culinaryReportSchema),
  }),
});

/**
 * Endpoint kompatibilitas sementara.
 * Tabel `culinary_reports` sudah dipensiunkan, jadi antrean dikembalikan kosong.
 */
export function createAdminCulinaryReportRoutes(deps: {
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 60, duration: 60 }));
  routes.use('*', deps.authenticate, authorizeRole('root', 'admin', 'reviewer'));

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Admin culinary reports'],
    summary: 'Antrean laporan kuliner (kompatibilitas)',
    request: { query: listReportsQuerySchema },
    responses: {
      200: { description: 'Daftar laporan', content: json(okListSchema) },
    },
  });

  const resolveRoute = createRoute({
    method: 'post',
    path: '/:id/resolve',
    tags: ['Admin culinary reports'],
    summary: 'Tindak lanjut laporan kuliner',
    request: {
      params: reportIdParamSchema,
      body: { content: json(resolveReportBodySchema) },
    },
    responses: {
      200: { description: 'Ditindaklanjuti', content: json(okNullResponseSchema) },
      404: { description: 'Laporan tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) => {
    const _ = c.req.valid('query');
    return c.json({
      success: true as const,
      data: { items: [] },
    });
  });

  routes.openapi(resolveRoute, (c) => {
    const _param = c.req.valid('param');
    const _body = c.req.valid('json');
    throw new NotFoundError('REPORT_NOT_FOUND', 'Laporan tidak ditemukan');
  });

  return routes;
}
