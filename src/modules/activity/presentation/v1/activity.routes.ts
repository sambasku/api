import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import { opaqueId } from '@/shared/validation/id';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { ActivityController } from './activity.controller';
import {
  listActivityQuerySchema,
  listActivityResponseSchema,
  recordCardShareResponseSchema,
  shareWordCardToFeedResponseSchema,
  updateActivityVisibilityBodySchema,
  updateActivityVisibilityResponseSchema,
} from './validators/activity.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

/** GET /api/v1/activity - feed lintas aktivitas publik (37-api). */
export function createActivityRoutes(deps: {
  controller: ActivityController;
  softAuthenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  authenticate?: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 100, duration: 60 }));
  // Setelah rateLimit supaya kuota tamu 100/menit/IP tetap terukur untuk semua,
  // termasuk yang tidak mengirim token sama sekali.
  routes.use('/', deps.softAuthenticate);

  const listRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Activity'],
  summary: 'Feed lintas aktivitas publik (beranda)',
  description:
    'Gabungan kata baru, komentar, vote, diskusi, kontribusi media, ' +
    'search-miss tayang, dan selamat datang akun terverifikasi. ' +
    'Auth opsional (tidak pernah 401). Cursor opaque (created_at + id); ' +
    'limit 1-50 (default 20). ' +
    '#193: `category` memfilter chips feed beranda (all | ' +
    'correction | explore | jinye | announcement | joined); default `all` = tanpa filter. ' +
    '#167: Bearer sah → baris milik sendiri selalu dibuang server; ' +
    'tamu/token basi tetap feed publik penuh. Query `exclude_self` ' +
    'deprecated (no-op), diterima untuk kompatibilitas klien lama.',
    request: { query: listActivityQuerySchema },
    responses: {
      200: {
        description: 'Daftar aktivitas terbaru',
        content: json(listActivityResponseSchema),
      },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(listRoute, ((c: any) => {
    const q = c.req.valid('query') as z.infer<typeof listActivityQuerySchema>;
    return deps.controller.list(c, q);
  }) as never);

  if (deps.authenticate) {
    routes.use(
      '/:id/visibility',
      deps.authenticate,
      rateLimit({
        points: 30,
        duration: 60,
        keyFn: (c) => {
          const user = (c.get('user') as AuthUser | undefined) ?? null;
          return `activity-visibility:${user?.user_id ?? 'unknown'}`;
        },
      }),
    );

    const visibilityRoute = createRoute({
      method: 'patch',
      path: '/:id/visibility',
      tags: ['Activity'],
      summary: 'Ubah visibilitas event aktivitas milik sendiri (mobile#402)',
      description:
        'Mengubah visibilitas event ubah avatar antara publik (`public`) dan hanya pemilik (`owner_only`).',
      request: {
        params: z.object({ id: opaqueId }),
        body: { content: json(updateActivityVisibilityBodySchema) },
      },
      responses: {
        200: {
          description: 'Visibilitas diperbarui',
          content: json(updateActivityVisibilityResponseSchema),
        },
        400: { description: 'Body tidak valid / kind tidak didukung', content: json(errorResponseSchema) },
        401: { description: 'Token tidak ada/invalid', content: json(errorResponseSchema) },
        403: { description: 'Bukan pemilik aktivitas', content: json(errorResponseSchema) },
        404: { description: 'Aktivitas tidak ditemukan', content: json(errorResponseSchema) },
        429: { description: 'Rate limit', content: json(errorResponseSchema) },
      },
    });

    routes.openapi(visibilityRoute, ((c: any) =>
      deps.controller.updateVisibility(
        c,
        c.req.valid('param').id,
        c.req.valid('json'),
      )) as never);
  }

  return routes;
}

/** POST /api/v1/words/:id/card-shares - catat share kartu sukses (sumber feed). */
export function createCardShareRoutes(deps: {
  controller: ActivityController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  // ponytail: tanpa gate scope klien; scope baru butuh token ulang di app lama.
  // Dampak maksimal: baris feed palsu milik user sendiri, dibatasi dedupe 24 jam + rate limit.
  const cardShareRateLimit = rateLimit({
    points: 30,
    duration: 3600,
    keyFn: (c) => {
      const user = (c.get('user') as AuthUser | undefined) ?? null;
      return `card-share:${user?.user_id ?? 'unknown'}`;
    },
  });
  routes.use('/:id/card-shares', deps.authenticate, cardShareRateLimit);
  routes.use('/:id/card-shares/feed', deps.authenticate, cardShareRateLimit);

  const recordRoute = createRoute({
    method: 'post',
    path: '/:id/card-shares',
    tags: ['Activity', 'Words'],
    summary: 'Catat share kartu kata yang sukses (login)',
    description:
      'Dipanggil app setelah share sheet tidak dibatalkan. Satu catatan per user+kata ' +
      'per 24 jam; panggilan ulang dalam jendela itu mengembalikan recorded=false (200).',
    request: { params: z.object({ id: opaqueId }) },
    responses: {
      201: { description: 'Tercatat', content: json(recordCardShareResponseSchema) },
      200: { description: 'Sudah tercatat 24 jam terakhir', content: json(recordCardShareResponseSchema) },
      401: { description: 'Token tidak ada/invalid', content: json(errorResponseSchema) },
      404: { description: 'Kata tidak ditemukan', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(recordRoute, ((c: any) =>
    deps.controller.recordCardShare(c, c.req.valid('param').id)) as never);

  const feedRoute = createRoute({
    method: 'post',
    path: '/:id/card-shares/feed',
    tags: ['Activity', 'Words'],
    summary: 'Bagikan kartu kata ke linimasa dengan gambar (login)',
    description:
      'Unggah PNG kartu hasil render app. Menulis/memperbarui event `card_shared` ' +
      'hari itu (dedupe per user+kata per hari); gambar + caption opsional di payload.',
    request: { params: z.object({ id: opaqueId }) },
    responses: {
      201: {
        description: 'Tercatat (baris word_card_shares baru)',
        content: json(shareWordCardToFeedResponseSchema),
      },
      200: {
        description: 'Event diperbarui (sudah tercatat 24 jam terakhir)',
        content: json(shareWordCardToFeedResponseSchema),
      },
      400: { description: 'Validasi / gambar tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Token tidak ada/invalid', content: json(errorResponseSchema) },
      404: { description: 'Kata tidak ditemukan', content: json(errorResponseSchema) },
      429: { description: 'Rate limit', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(feedRoute, ((c: any) =>
    deps.controller.shareWordCardToFeed(c, c.req.valid('param').id)) as never);

  return routes;
}
