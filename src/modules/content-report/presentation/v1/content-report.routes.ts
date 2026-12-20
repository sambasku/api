import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { authorizeRole } from '@/shared/middlewares/authorize-role.middleware';
import {
  clientIpKey,
  rateLimit,
} from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { ContentReportController } from './content-report.controller';
import {
  contentReportIdParamSchema,
  contentReportItemResponseSchema,
  contentReportListResponseSchema,
  createContentReportResponseSchema,
  listContentReportsQuerySchema,
  resolveContentReportBodySchema,
  submitContentReportBodySchema,
  contentReportUploadTokenQuerySchema,
  uploadCredentialsResponseSchema,
} from './validators/content-report.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

export interface ContentReportRoutesDeps {
  controller: ContentReportController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

const tokenUserLimit = rateLimit({
  points: 20,
  duration: 3600,
  keyFn: (c) => {
    const user = (c.get('user') as AuthUser | undefined) ?? null;
    return user ? `content-report-tok:user:${user.user_id}` : '';
  },
});
const tokenIpLimit = rateLimit({
  points: 40,
  duration: 3600,
  keyFn: (c) => `content-report-tok:ip:${clientIpKey(c)}`,
});

/** Mount di `/api/v1/content-reports`. */
export function createContentReportRoutes(deps: ContentReportRoutesDeps) {
  const routes = createOpenApiApp();

  routes.use('/upload-token', deps.authenticate, tokenUserLimit, tokenIpLimit);

  const uploadTokenRoute = createRoute({
    method: 'get',
    path: '/upload-token',
    tags: ['Content Reports'],
    summary:
      'Kredensial direct-upload ImageKit (wajib login), folder hanya /content-reports',
    request: { query: contentReportUploadTokenQuerySchema },
    responses: {
      200: {
        description: 'Token + signature upload',
        content: json(uploadCredentialsResponseSchema),
      },
      400: {
        description: 'Folder bukan /content-reports',
        content: json(errorResponseSchema),
      },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
      503: {
        description: 'Provider gambar belum dikonfigurasi',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.openapi(uploadTokenRoute, (c) =>
    deps.controller.uploadCredentials(c, c.req.valid('query').folder) as never,
  );

  routes.use(
    '/',
    deps.authenticate,
    ...(deps.requireLegalConsent ? [deps.requireLegalConsent] : []),
    rateLimit({
      points: 20,
      duration: 3600,
      keyFn: (c) => {
        const user = (c.get('user') as AuthUser | undefined) ?? null;
        return `content-report:${user?.user_id ?? 'unknown'}`;
      },
    }),
  );

  const submitRoute = createRoute({
    method: 'post',
    path: '/',
    tags: ['Content Reports'],
    summary:
      'Laporkan UGC (komentar, diskusi, chat, profil, voice). Konten tetap tayang sampai ditinjau.',
    request: { body: { content: json(submitContentReportBodySchema) } },
    responses: {
      200: {
        description: 'Laporan open sudah ada (duplikat diam)',
        content: json(createContentReportResponseSchema),
      },
      201: {
        description: 'Laporan tersimpan',
        content: json(createContentReportResponseSchema),
      },
      400: { description: 'Body tidak valid / konten sendiri', content: json(errorResponseSchema) },
      401: { description: 'Unauthorized', content: json(errorResponseSchema) },
      404: { description: 'Target tidak ditemukan', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(submitRoute, (c) =>
    deps.controller.submit(c, c.req.valid('json')) as never,
  );

  return routes;
}

export interface AdminContentReportRoutesDeps {
  controller: ContentReportController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

export function createAdminContentReportRoutes(deps: AdminContentReportRoutesDeps) {
  const routes = createOpenApiApp();

  const admin = [
    deps.authenticate,
    authorizeRole('admin', 'root', 'reviewer', 'editor'),
    rateLimit({
      points: 100,
      duration: 60,
      keyFn: (c) => {
        const user = (c.get('user') as AuthUser | undefined) ?? null;
        return `admin-content-report:${user?.user_id ?? 'unknown'}`;
      },
    }),
  ] as const;

  routes.use('/', ...admin);
  routes.use('/:id/resolve', ...admin);

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Content Reports', 'Admin'],
    summary: 'Antrean laporan UGC',
    request: { query: listContentReportsQuerySchema },
    responses: {
      200: {
        description: 'Daftar laporan',
        content: json(contentReportListResponseSchema),
      },
      401: { description: 'Token tidak ada/invalid', content: json(errorResponseSchema) },
      403: { description: 'Role tidak diizinkan', content: json(errorResponseSchema) },
    },
  });

  const resolveRoute = createRoute({
    method: 'post',
    path: '/:id/resolve',
    tags: ['Content Reports', 'Admin'],
    summary: 'Tutup laporan (hapus konten tetap lewat aksi admin terpisah)',
    request: {
      params: contentReportIdParamSchema,
      body: { content: json(resolveContentReportBodySchema) },
    },
    responses: {
      200: {
        description: 'Laporan ditutup',
        content: json(contentReportItemResponseSchema),
      },
      401: { description: 'Token tidak ada/invalid', content: json(errorResponseSchema) },
      403: { description: 'Role tidak diizinkan', content: json(errorResponseSchema) },
      404: { description: 'Laporan tidak ditemukan', content: json(errorResponseSchema) },
      409: { description: 'Laporan sudah ditutup', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, (c) =>
    deps.controller.list(c, c.req.valid('query')) as never,
  );
  routes.openapi(resolveRoute, (c) =>
    deps.controller.resolve(c, c.req.valid('param').id, c.req.valid('json')) as never,
  );

  return routes;
}
