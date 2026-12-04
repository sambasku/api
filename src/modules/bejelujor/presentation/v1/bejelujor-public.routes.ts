import type { Context, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { UnauthorizedError, ValidationError } from '@/shared/errors/app-error';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import type { AppVariables } from '@/shared/types';
import { BJ_ULID_RE } from '../../domain/ops';
import type { BejelujorPublicService } from '../../application/bejelujor-public.service';

const treeIdPattern = BJ_ULID_RE;

const createShareBody = z.object({
  include_living: z.boolean().optional().default(false),
});

export interface BejelujorPublicRoutesDeps {
  service: BejelujorPublicService;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

type AppContext = Context<{ Variables: AppVariables }>;

function userIdOf(c: AppContext): string {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError('Kamu harus login untuk mengakses fitur ini.');
  return user.user_id;
}

function treeIdOf(c: AppContext): string {
  const id = c.req.param('id') ?? '';
  if (!treeIdPattern.test(id)) {
    throw new ValidationError([{ field: 'id', message: 'ID silsilah tidak valid.' }]);
  }
  return id;
}

const perUser = (points: number) =>
  rateLimit({
    points,
    duration: 60,
    keyFn: (c) => c.get('user')?.user_id ?? '',
  });

const perIp = (points: number) =>
  rateLimit({
    points,
    duration: 60,
    keyFn: (c) => c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'anon',
  });

/**
 * Tautan publik silsilah (Phase 5F).
 * Mount di /api/v1/bejelujor.
 */
export function createBejelujorPublicRoutes(deps: BejelujorPublicRoutesDeps) {
  const routes = createOpenApiApp();
  const auth = deps.authenticate;

  routes.post('/trees/:id/public-shares', auth, perUser(10), async (c) => {
    const raw: unknown = await c.req.json().catch(() => ({}));
    const parsed = createShareBody.safeParse(raw ?? {});
    if (!parsed.success) {
      throw new ValidationError([
        { field: 'include_living', message: 'include_living harus boolean.' },
      ]);
    }
    const data = await deps.service.createShare(
      userIdOf(c),
      treeIdOf(c),
      parsed.data.include_living,
    );
    return c.json({ success: true as const, data }, 201);
  });

  routes.get('/trees/:id/public-shares', auth, perUser(30), async (c) => {
    const data = await deps.service.listShares(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.delete('/trees/:id/public-shares/:slug', auth, perUser(10), async (c) => {
    const slug = (c.req.param('slug') ?? '').trim().toLowerCase();
    if (slug.length < 8) {
      throw new ValidationError([{ field: 'slug', message: 'Slug tautan tidak valid.' }]);
    }
    const data = await deps.service.revokeShare(userIdOf(c), treeIdOf(c), slug);
    return c.json({ success: true as const, data });
  });

  routes.get('/public/:slug', perIp(60), async (c) => {
    const slug = (c.req.param('slug') ?? '').trim().toLowerCase();
    const data = await deps.service.getPublicSnapshot(slug);
    return c.json({ success: true as const, data });
  });

  return routes;
}
