import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { TuturAdatController } from './tutur-adat.controller';
import {
  adminCreateEntryBodySchema,
  adminUpdateEntryBodySchema,
  commentIdParamSchema,
  contributionIdParamSchema,
  createCommentBodySchema,
  entryCommentsQuerySchema,
  entryIdParamSchema,
  entrySlugParamSchema,
  listAdminContributionsQuerySchema,
  listAdminEntriesQuerySchema,
  listEntriesQuerySchema,
  listReportsQuerySchema,
  listTagsQuerySchema,
  reportIdParamSchema,
  resubmitContributionBodySchema,
  resolveReportBodySchema,
  reviewContributionBodySchema,
  revisionIdParamSchema,
  searchEntriesQuerySchema,
  setEntryClapsBodySchema,
  submitContributionBodySchema,
  submitReportBodySchema,
  updateCommentBodySchema,
} from './validators/tutur-adat.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

const ok = z.object({ success: z.literal(true), data: z.unknown() });
const okResponse = (description: string) => ({
  description,
  content: json(ok),
});

function userKey(prefix: string) {
  return (c: { get: (k: 'user') => AuthUser | undefined }) => {
    const user = c.get('user');
    return user ? `${prefix}:user:${user.user_id}` : '';
  };
}

export interface TuturAdatRoutesDeps {
  controller: TuturAdatController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  optionalAuthenticate?: MiddlewareHandler<{ Variables: AppVariables }>;
  requireApprovedClient?: MiddlewareHandler<{ Variables: AppVariables }>;
  requireLegalConsent?: MiddlewareHandler<{ Variables: AppVariables }>;
}

/**
 * Rute Tutur Adat publik + user. Di-mount di `/api/v1/tutur-adat`.
 * Literal didaftarkan SEBELUM `/:slug`.
 */
export function createTuturAdatRoutes(deps: TuturAdatRoutesDeps) {
  const routes = createOpenApiApp();
  const consent = deps.requireLegalConsent ? [deps.requireLegalConsent] : [];
  const client = deps.requireApprovedClient ? [deps.requireApprovedClient] : [];

  const publicRead = [rateLimit({ points: 300, duration: 60 })] as const;
  routes.use('/entries', ...publicRead);
  routes.use('/entries/search', ...publicRead);
  if (deps.optionalAuthenticate) {
    routes.use('/entries/:slug', deps.optionalAuthenticate);
  }
  routes.use('/entries/:slug', ...publicRead);
  routes.use('/categories', ...publicRead);
  routes.use('/tags', ...publicRead);
  if (deps.optionalAuthenticate) {
    routes.use('/entries/:id/comments', deps.optionalAuthenticate);
  }
  routes.use('/entries/:id/comments', ...publicRead);

  const writeBase = [deps.authenticate, ...consent, ...client] as const;
  routes.use(
    '/contributions',
    ...writeBase,
    rateLimit({ points: 3, duration: 3600, keyFn: userKey('tutur-adat-contrib') }),
  );
  routes.use(
    '/contributions/:id',
    ...writeBase,
    rateLimit({ points: 10, duration: 3600, keyFn: userKey('tutur-adat-contrib') }),
  );
  routes.use(
    '/entries/:id/comments',
    deps.authenticate,
    ...consent,
    ...client,
    rateLimit({ points: 30, duration: 3600, keyFn: userKey('tutur-adat-comment') }),
  );
  routes.use(
    '/comments/:id',
    deps.authenticate,
    ...consent,
    ...client,
    rateLimit({ points: 30, duration: 3600, keyFn: userKey('tutur-adat-comment') }),
  );
  routes.use(
    '/reports',
    deps.authenticate,
    ...consent,
    rateLimit({ points: 10, duration: 3600, keyFn: userKey('tutur-adat-report') }),
  );
  routes.use(
    '/me/contributions',
    deps.authenticate,
    rateLimit({ points: 120, duration: 60, keyFn: userKey('tutur-adat-contrib-me') }),
  );
  routes.use(
    '/entries/:id/claps',
    ...writeBase,
    rateLimit({ points: 120, duration: 3600, keyFn: userKey('tutur-adat-clap') }),
  );

  const specs = [
    createRoute({
      method: 'get',
      path: '/entries',
      tags: ['Tutur Adat'],
      summary: 'Daftar entri tayang',
      request: { query: listEntriesQuerySchema },
      responses: {
        200: okResponse('Daftar entri'),
        400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
      },
    }),
    createRoute({
      method: 'get',
      path: '/entries/search',
      tags: ['Tutur Adat'],
      summary: 'Cari entri tayang (FTS)',
      request: { query: searchEntriesQuerySchema },
      responses: {
        200: okResponse('Hasil pencarian'),
        400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
      },
    }),
    createRoute({
      method: 'get',
      path: '/categories',
      tags: ['Tutur Adat'],
      summary: 'Katalog kategori Tutur Adat',
      responses: { 200: okResponse('Daftar kategori') },
    }),
    createRoute({
      method: 'get',
      path: '/tags',
      tags: ['Tutur Adat'],
      summary: 'Autocomplete tag',
      request: { query: listTagsQuerySchema },
      responses: { 200: okResponse('Daftar tag') },
    }),
    createRoute({
      method: 'get',
      path: '/me/contributions',
      tags: ['Tutur Adat'],
      summary: 'Riwayat usulan milik user',
      request: { query: entryCommentsQuerySchema },
      responses: { 200: okResponse('Daftar usulan') },
    }),
    createRoute({
      method: 'post',
      path: '/contributions',
      tags: ['Tutur Adat'],
      summary: 'Kirim usulan entri baru/edit',
      request: { body: { content: json(submitContributionBodySchema) } },
      responses: {
        201: okResponse('Usulan tersimpan / entri tayang'),
        400: { description: 'Body tidak valid', content: json(errorResponseSchema) },
      },
    }),
    createRoute({
      method: 'patch',
      path: '/contributions/:id',
      tags: ['Tutur Adat'],
      summary: 'Kirim ulang usulan needs_revision',
      request: {
        params: contributionIdParamSchema,
        body: { content: json(resubmitContributionBodySchema) },
      },
      responses: { 200: okResponse('Usulan diperbarui') },
    }),
    createRoute({
      method: 'post',
      path: '/reports',
      tags: ['Tutur Adat'],
      summary: 'Laporkan entri atau komentar',
      request: { body: { content: json(submitReportBodySchema) } },
      responses: { 201: okResponse('Laporan tersimpan') },
    }),
    createRoute({
      method: 'get',
      path: '/entries/:id/comments',
      tags: ['Tutur Adat'],
      summary: 'Daftar komentar entri',
      request: {
        params: entryIdParamSchema,
        query: entryCommentsQuerySchema,
      },
      responses: { 200: okResponse('Daftar komentar') },
    }),
    createRoute({
      method: 'post',
      path: '/entries/:id/comments',
      tags: ['Tutur Adat'],
      summary: 'Kirim komentar',
      request: {
        params: entryIdParamSchema,
        body: { content: json(createCommentBodySchema) },
      },
      responses: { 201: okResponse('Komentar tersimpan') },
    }),
    createRoute({
      method: 'patch',
      path: '/comments/:id',
      tags: ['Tutur Adat'],
      summary: 'Ubah komentar milik sendiri',
      request: {
        params: commentIdParamSchema,
        body: { content: json(updateCommentBodySchema) },
      },
      responses: { 200: okResponse('Komentar diperbarui') },
    }),
    createRoute({
      method: 'delete',
      path: '/comments/:id',
      tags: ['Tutur Adat'],
      summary: 'Hapus komentar milik sendiri',
      request: { params: commentIdParamSchema },
      responses: { 200: okResponse('Komentar dihapus') },
    }),
    createRoute({
      method: 'put',
      path: '/entries/:id/claps',
      tags: ['Tutur Adat'],
      summary: 'Set jumlah clap user pada entri (0-50)',
      request: {
        params: entryIdParamSchema,
        body: { content: json(setEntryClapsBodySchema) },
      },
      responses: {
        200: okResponse('Clap tersimpan'),
        404: {
          description: 'Entri tidak ditemukan',
          content: json(errorResponseSchema),
        },
      },
    }),
    createRoute({
      method: 'get',
      path: '/entries/:slug',
      tags: ['Tutur Adat'],
      summary: 'Detail entri berdasarkan slug',
      request: { params: entrySlugParamSchema },
      responses: {
        200: okResponse('Detail entri'),
        404: { description: 'Tidak ditemukan', content: json(errorResponseSchema) },
      },
    }),
  ];

  const handlers = [
    (c: Parameters<TuturAdatController['list']>[0]) => deps.controller.list(c),
    (c: Parameters<TuturAdatController['search']>[0]) => deps.controller.search(c),
    (c: Parameters<TuturAdatController['listCategories']>[0]) =>
      deps.controller.listCategories(c),
    (c: Parameters<TuturAdatController['listTags']>[0]) => deps.controller.listTags(c),
    (c: Parameters<TuturAdatController['listMyContributions']>[0]) =>
      deps.controller.listMyContributions(c),
    (c: Parameters<TuturAdatController['submitContribution']>[0]) =>
      deps.controller.submitContribution(c),
    (c: Parameters<TuturAdatController['resubmitContribution']>[0]) =>
      deps.controller.resubmitContribution(c),
    (c: Parameters<TuturAdatController['submitReport']>[0]) =>
      deps.controller.submitReport(c),
    (c: Parameters<TuturAdatController['listComments']>[0]) =>
      deps.controller.listComments(c),
    (c: Parameters<TuturAdatController['createComment']>[0]) =>
      deps.controller.createComment(c),
    (c: Parameters<TuturAdatController['updateComment']>[0]) =>
      deps.controller.updateComment(c),
    (c: Parameters<TuturAdatController['deleteComment']>[0]) =>
      deps.controller.deleteComment(c),
    (c: Parameters<TuturAdatController['setClaps']>[0]) =>
      deps.controller.setClaps(c),
    (c: Parameters<TuturAdatController['detail']>[0]) => deps.controller.detail(c),
  ];

  specs.forEach((spec, i) => {
    routes.openapi(spec, handlers[i]! as never);
  });

  return routes;
}

/** Rute admin Tutur Adat. Di-mount di `/api/v1/admin/tutur-adat`. */
export function createAdminTuturAdatRoutes(deps: TuturAdatRoutesDeps) {
  const routes = createOpenApiApp();
  routes.use(
    '*',
    deps.authenticate,
    rateLimit({ points: 500, duration: 60 }),
  );

  const specs = [
    createRoute({
      method: 'get',
      path: '/entries',
      tags: ['Tutur Adat Admin'],
      summary: 'Daftar entri (semua status)',
      request: { query: listAdminEntriesQuerySchema },
      responses: { 200: okResponse('Daftar entri') },
    }),
    createRoute({
      method: 'post',
      path: '/entries',
      tags: ['Tutur Adat Admin'],
      summary: 'Buat entri',
      request: { body: { content: json(adminCreateEntryBodySchema) } },
      responses: { 201: okResponse('Entri dibuat') },
    }),
    createRoute({
      method: 'patch',
      path: '/entries/:id',
      tags: ['Tutur Adat Admin'],
      summary: 'Ubah entri',
      request: {
        params: entryIdParamSchema,
        body: { content: json(adminUpdateEntryBodySchema) },
      },
      responses: { 200: okResponse('Entri diperbarui') },
    }),
    createRoute({
      method: 'delete',
      path: '/entries/:id',
      tags: ['Tutur Adat Admin'],
      summary: 'Arsip + soft-delete entri',
      request: { params: entryIdParamSchema },
      responses: { 200: okResponse('Entri dihapus') },
    }),
    createRoute({
      method: 'get',
      path: '/entries/:id/revisions',
      tags: ['Tutur Adat Admin'],
      summary: 'Riwayat revisi entri',
      request: { params: entryIdParamSchema },
      responses: { 200: okResponse('Daftar revisi') },
    }),
    createRoute({
      method: 'post',
      path: '/entries/:id/revisions/:revisionId/restore',
      tags: ['Tutur Adat Admin'],
      summary: 'Pulihkan entri dari versi lama (menulis revisi baru)',
      request: { params: revisionIdParamSchema },
      responses: { 200: okResponse('Entri dipulihkan') },
    }),
    createRoute({
      method: 'get',
      path: '/contributions',
      tags: ['Tutur Adat Admin'],
      summary: 'Antrean usulan',
      request: { query: listAdminContributionsQuerySchema },
      responses: { 200: okResponse('Daftar usulan') },
    }),
    createRoute({
      method: 'post',
      path: '/contributions/:id/review',
      tags: ['Tutur Adat Admin'],
      summary: 'Review usulan',
      request: {
        params: contributionIdParamSchema,
        body: { content: json(reviewContributionBodySchema) },
      },
      responses: { 200: okResponse('Hasil review') },
    }),
    createRoute({
      method: 'post',
      path: '/comments/:id/takedown',
      tags: ['Tutur Adat Admin'],
      summary: 'Takedown komentar',
      request: { params: commentIdParamSchema },
      responses: { 200: okResponse('Komentar ditakedown') },
    }),
    createRoute({
      method: 'get',
      path: '/reports',
      tags: ['Tutur Adat Admin'],
      summary: 'Antrean laporan',
      request: { query: listReportsQuerySchema },
      responses: { 200: okResponse('Daftar laporan') },
    }),
    createRoute({
      method: 'post',
      path: '/reports/:id/resolve',
      tags: ['Tutur Adat Admin'],
      summary: 'Selesaikan laporan',
      request: {
        params: reportIdParamSchema,
        body: { content: json(resolveReportBodySchema) },
      },
      responses: { 200: okResponse('Laporan diselesaikan') },
    }),
  ];

  const handlers = [
    (c: Parameters<TuturAdatController['adminListEntries']>[0]) =>
      deps.controller.adminListEntries(c),
    (c: Parameters<TuturAdatController['adminCreateEntry']>[0]) =>
      deps.controller.adminCreateEntry(c),
    (c: Parameters<TuturAdatController['adminUpdateEntry']>[0]) =>
      deps.controller.adminUpdateEntry(c),
    (c: Parameters<TuturAdatController['adminDeleteEntry']>[0]) =>
      deps.controller.adminDeleteEntry(c),
    (c: Parameters<TuturAdatController['adminListRevisions']>[0]) =>
      deps.controller.adminListRevisions(c),
    (c: Parameters<TuturAdatController['adminRestoreRevision']>[0]) =>
      deps.controller.adminRestoreRevision(c),
    (c: Parameters<TuturAdatController['adminListContributions']>[0]) =>
      deps.controller.adminListContributions(c),
    (c: Parameters<TuturAdatController['adminReviewContribution']>[0]) =>
      deps.controller.adminReviewContribution(c),
    (c: Parameters<TuturAdatController['adminTakedownComment']>[0]) =>
      deps.controller.adminTakedownComment(c),
    (c: Parameters<TuturAdatController['adminListReports']>[0]) =>
      deps.controller.adminListReports(c),
    (c: Parameters<TuturAdatController['adminResolveReport']>[0]) =>
      deps.controller.adminResolveReport(c),
  ];

  specs.forEach((spec, i) => {
    routes.openapi(spec, handlers[i]! as never);
  });

  return routes;
}
