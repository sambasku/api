import type { Context, MiddlewareHandler } from 'hono';
import type { ZodType } from 'zod';
import { UnauthorizedError, ValidationError } from '@/shared/errors/app-error';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import type { AppVariables } from '@/shared/types';
import { BJ_ULID_RE, opsBodySchema, snapshotSchema } from '../../domain/ops';
import type { BejelujorSyncService } from '../../application/bejelujor-sync.service';

const treeIdPattern = BJ_ULID_RE;
const SINCE_PATTERN = /^\d{1,9}$/;

export interface BejelujorSyncRoutesDeps {
  service: BejelujorSyncService;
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

/** Body JSON dicek dengan schema. Error pertama dilaporkan ke klien. */
async function bodyOr400<T>(c: AppContext, schema: ZodType<T>): Promise<T> {
  const raw: unknown = await c.req.json().catch(() => null);
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.slice(0, 5).map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      })),
    );
  }
  return result.data;
}

/** Limit per user (bukan per IP): semua endpoint ini sudah butuh login. */
const perUser = (points: number) =>
  rateLimit({
    points,
    duration: 60,
    keyFn: (c) => c.get('user')?.user_id ?? '',
  });

/**
 * Sinkronisasi silsilah online, mount di /api/v1/bejelujor.
 * `authenticate` dipasang per route (bukan `use('*')`) supaya tidak ikut ke
 * route lain di bawah prefix yang sama, misalnya /dev/cloudinary.
 */
export function createBejelujorSyncRoutes(deps: BejelujorSyncRoutesDeps) {
  const routes = createOpenApiApp();
  const auth = deps.authenticate;

  routes.post('/trees', auth, perUser(5), async (c) => {
    const body = await bodyOr400(c, snapshotSchema);
    const data = await deps.service.createFromSnapshot(userIdOf(c), body);
    return c.json({ success: true as const, data }, 201);
  });

  /** Daftar silsilah online di mana user anggota aktif (rehydrate cache HP). */
  routes.get('/trees', auth, perUser(30), async (c) => {
    const data = await deps.service.listMyTrees(userIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.get('/trees/:id/changes', auth, perUser(120), async (c) => {
    const sinceRaw = c.req.query('since') ?? '0';
    if (!SINCE_PATTERN.test(sinceRaw)) {
      throw new ValidationError([{ field: 'since', message: 'since harus angka rev.' }]);
    }
    const data = await deps.service.pull(userIdOf(c), treeIdOf(c), Number(sinceRaw));
    return c.json({ success: true as const, data });
  });

  /** Rev ringan untuk poll indikator remote changes (bukan unduh baris). */
  routes.get('/trees/:id/rev', auth, perUser(120), async (c) => {
    const data = await deps.service.getRev(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.post('/trees/:id/ops', auth, perUser(120), async (c) => {
    const treeId = treeIdOf(c);
    const body = await bodyOr400(c, opsBodySchema);
    const data = await deps.service.push(userIdOf(c), treeId, body);
    return c.json({ success: true as const, data });
  });

  routes.delete('/trees/:id', auth, perUser(5), async (c) => {
    const data = await deps.service.deleteTree(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.post('/trees/:id/fork', auth, perUser(5), async (c) => {
    const data = await deps.service.forkTree(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data }, 201);
  });

  routes.get('/trees/:id/history', auth, perUser(60), async (c) => {
    const entity = c.req.query('entity') || undefined;
    const entityId = c.req.query('entity_id') || undefined;
    const limitRaw = c.req.query('limit');
    const limit = limitRaw && /^\d{1,3}$/.test(limitRaw) ? Number(limitRaw) : undefined;
    const data = await deps.service.listHistory(userIdOf(c), treeIdOf(c), {
      entity,
      entity_id: entityId,
      limit,
    });
    return c.json({ success: true as const, data });
  });

  return routes;
}
