import type { MiddlewareHandler } from 'hono';
import { createRoute } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import { errorResponseSchema } from '@/shared/openapi/error-response.schema';
import type { AppVariables } from '@/shared/types';
import type { UserController } from './user.controller';
import {
  avatarUploadResponseSchema,
  mentionSuggestQuerySchema,
  mentionSuggestResponseSchema,
  publicActivityQuerySchema,
  publicActivityResponseSchema,
  publicProfileParamsSchema,
  publicProfileResponseSchema,
} from './validators/public-profile.validator';
import {
  myProfileResponseSchema,
  updateMyProfileSchema,
  usernameAvailabilityQuerySchema,
  usernameAvailabilityResponseSchema,
  usernameHistoryResponseSchema,
} from './validators/update-my-profile.validator';

const json = <T extends z.ZodType>(schema: T) => ({
  'application/json': { schema },
});

// Cache suggest 10 detik (in-memory, single instance - ganti Redis saat multi-instance)
interface SuggestCacheEntry {
  data: Array<{ id: string; username: string; display_name: string; avatar_url: string | null }>;
  expires: number;
}
const suggestCache = new Map<string, SuggestCacheEntry>();
const SUGGEST_CACHE_TTL_MS = 10_000;

function getCachedSuggest(key: string): SuggestCacheEntry['data'] | null {
  const entry = suggestCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    suggestCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedSuggest(key: string, data: SuggestCacheEntry['data']): void {
  suggestCache.set(key, { data, expires: Date.now() + SUGGEST_CACHE_TTL_MS });
}

export function createPublicUserRoutes(deps: {
  controller: UserController;
  softAuthenticate?: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();
  routes.use('*', rateLimit({ points: 100, duration: 60 }));
  if (deps.softAuthenticate) {
    routes.use('/:username/activity', deps.softAuthenticate);
    routes.use('/:username', deps.softAuthenticate);
    routes.use('/suggest', deps.softAuthenticate);
  }

  const activityRoute = createRoute({
    method: 'get',
    path: '/:username/activity',
    tags: ['Users'],
    summary: 'Aktivitas publik terbaru by username (tanpa auth)',
    request: {
      params: publicProfileParamsSchema,
      query: publicActivityQuerySchema,
    },
    responses: {
      200: { description: 'Daftar aktivitas', content: json(publicActivityResponseSchema) },
      400: { description: 'Username tidak valid', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan', content: json(errorResponseSchema) },
    },
  });

  const profileRoute = createRoute({
    method: 'get',
    path: '/:username',
    tags: ['Users'],
    summary: 'Profil publik by username (auth opsional, tanpa PII)',
    request: { params: publicProfileParamsSchema },
    responses: {
      200: { description: 'Profil publik', content: json(publicProfileResponseSchema) },
      400: { description: 'Username tidak valid', content: json(errorResponseSchema) },
      404: { description: 'User tidak ditemukan / nonaktif / terhapus', content: json(errorResponseSchema) },
    },
  });

  const suggestRoute = createRoute({
    method: 'get',
    path: '/suggest',
    tags: ['Users'],
    summary:
      'Saran username untuk mention (auth opsional; filter blok either-way bila login)',
    request: {
      query: mentionSuggestQuerySchema,
    },
    responses: {
      200: {
        description: 'Daftar user',
        content: json(mentionSuggestResponseSchema),
      },
    },
  });

  routes.openapi(suggestRoute, async (c) => {
    const q = c.req.valid('query').q;
    const viewerId = c.get('user')?.user_id ?? null;
    // Cache per viewer supaya hasil filter blok tidak bocor antar user.
    const cacheKey = `suggest:${viewerId ?? 'anon'}:${q.toLowerCase()}`;

    const cached = getCachedSuggest(cacheKey);
    if (cached) {
      return c.json({
        success: true as const,
        data: { items: cached },
      });
    }

    try {
      const items = await deps.controller.suggestMentionInternal(q, viewerId);
      const serialized = items.map((item) => ({
        id: item.id,
        username: item.username,
        display_name: item.displayName,
        avatar_url: item.avatarUrl ?? null,
      }));
      setCachedSuggest(cacheKey, serialized);
      return c.json({
        success: true as const,
        data: { items: serialized },
      });
    } catch (err) {
      console.warn(JSON.stringify({
        level: 'warn',
        msg: 'mention suggest error',
        query: q,
        error: err instanceof Error ? err.message : String(err),
      }));
      return c.json({
        success: true as const,
        data: { items: [] },
      });
    }
  });
  routes.openapi(profileRoute, (c) =>
    deps.controller.publicProfile(c, c.req.valid('param').username) as never,
  );
  routes.openapi(activityRoute, (c) =>
    deps.controller.publicActivity(
      c,
      c.req.valid('param').username,
      c.req.valid('query'),
    ) as never,
  );

  return routes;
}

/** GET/PATCH /api/v1/users/me - edit username, display_name, bio, kecamatan, desa. Mount sebelum /:username. */
export function createMeProfileRoutes(deps: {
  controller: UserController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  /** Gate azp + scope profile.read pada PATCH. */
  requireApprovedClient?: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();

  // Auth + rate limit bersama (GET/PATCH / + cek username). 40/menit
  // supaya debounce ketik username tidak cepat kena 429.
  routes.use(
    '*',
    deps.authenticate,
    rateLimit({ points: 40, duration: 60, keyFn: (c) => `me-profile:${c.get('user')?.user_id}` }),
  );
  if (deps.requireApprovedClient) {
    routes.on('patch', '/', deps.requireApprovedClient);
  }

  const getRoute = createRoute({
    method: 'get',
    path: '/',
    tags: ['Users'],
    summary: 'Profil sendiri (prefill editor)',
    responses: {
      200: { description: 'Profil sendiri', content: json(myProfileResponseSchema) },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
    },
  });

  const usernameAvailabilityRoute = createRoute({
    method: 'get',
    path: '/username-availability',
    tags: ['Users'],
    summary: 'Cek ketersediaan username sebelum simpan profil',
    request: { query: usernameAvailabilityQuerySchema },
    responses: {
      200: {
        description: 'Status username',
        content: json(usernameAvailabilityResponseSchema),
      },
      400: { description: 'Query tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
    },
  });

  const usernameHistoryRoute = createRoute({
    method: 'get',
    path: '/username-history',
    tags: ['Users'],
    summary: 'Riwayat ganti username (privat pemilik)',
    responses: {
      200: {
        description: 'Daftar perubahan username',
        content: json(usernameHistoryResponseSchema),
      },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
    },
  });

  const patchRoute = createRoute({
    method: 'patch',
    path: '/',
    tags: ['Users'],
    summary: 'Edit username, display_name, bio, kecamatan, dan/atau desa',
    request: { body: { content: json(updateMyProfileSchema) } },
    responses: {
      200: { description: 'Profil diperbarui', content: json(myProfileResponseSchema) },
      400: { description: 'Body tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
      409: {
        description: 'Username sudah dipakai atau cooldown belum selesai',
        content: json(errorResponseSchema),
      },
    },
  });

  routes.openapi(getRoute, (c) => deps.controller.getMyProfile(c) as never);
  routes.openapi(usernameAvailabilityRoute, (c) =>
    deps.controller.checkUsernameAvailability(
      c,
      c.req.valid('query').username,
    ) as never,
  );
  routes.openapi(usernameHistoryRoute, (c) =>
    deps.controller.getUsernameHistory(c) as never,
  );
  routes.openapi(patchRoute, (c) =>
    deps.controller.updateMyProfile(c, c.req.valid('json')) as never,
  );

  return routes;
}

export function createMeAvatarRoutes(deps: {
  controller: UserController;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
  /** Gate azp + scope profile.read pada upload/hapus avatar. */
  requireApprovedClient?: MiddlewareHandler<{ Variables: AppVariables }>;
}) {
  const routes = createOpenApiApp();

  routes.use(
    '/',
    deps.authenticate,
    ...(deps.requireApprovedClient ? [deps.requireApprovedClient] : []),
    rateLimit({ points: 20, duration: 60 }),
  );

  routes.use(
    '/',
    bodyLimit({
      maxSize: 6 * 1024 * 1024,
      onError: (c) =>
        c.json(
          {
            success: false as const,
            error_code: 'IMAGE_TOO_LARGE',
            message: 'File gambar terlalu besar (maks 5 MB)',
          },
          400,
        ),
    }),
  );

  const uploadRoute = createRoute({
    method: 'post',
    path: '/',
    tags: ['Users'],
    summary: 'Upload / ganti avatar (multipart field `file`)',
    responses: {
      200: { description: 'Avatar tersimpan', content: json(avatarUploadResponseSchema) },
      400: { description: 'File tidak valid', content: json(errorResponseSchema) },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
      503: { description: 'Storage belum dikonfigurasi', content: json(errorResponseSchema) },
    },
  });

  const deleteRoute = createRoute({
    method: 'delete',
    path: '/',
    tags: ['Users'],
    summary: 'Hapus avatar',
    responses: {
      204: { description: 'Avatar dihapus' },
      401: { description: 'Token tidak ada', content: json(errorResponseSchema) },
    },
  });

  routes.openapi(uploadRoute, (c) => deps.controller.uploadAvatar(c) as never);
  routes.openapi(deleteRoute, (c) => deps.controller.deleteAvatar(c) as never);

  return routes;
}
