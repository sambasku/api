import type { Context, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { UnauthorizedError, ValidationError } from '@/shared/errors/app-error';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import type { AppVariables } from '@/shared/types';
import { BJ_ULID_RE } from '../../domain/ops';
import type { BejelujorMembersService } from '../../application/bejelujor-members.service';

const treeIdPattern = BJ_ULID_RE;
const inviteRoleSchema = z.object({
  role: z.enum(['editor', 'viewer']),
});

export interface BejelujorMembersRoutesDeps {
  service: BejelujorMembersService;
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

function tokenOf(c: AppContext): string {
  const token = c.req.param('token') ?? '';
  if (!treeIdPattern.test(token)) {
    throw new ValidationError([{ field: 'token', message: 'Token undangan tidak valid.' }]);
  }
  return token;
}

const perUser = (points: number) =>
  rateLimit({
    points,
    duration: 60,
    keyFn: (c) => c.get('user')?.user_id ?? '',
  });

/**
 * Anggota + undangan silsilah (Phase 5). Mount di /api/v1/bejelujor.
 */
export function createBejelujorMembersRoutes(deps: BejelujorMembersRoutesDeps) {
  const routes = createOpenApiApp();
  const auth = deps.authenticate;

  routes.get('/trees/:id/members', auth, perUser(60), async (c) => {
    const data = await deps.service.listMembers(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.get('/trees/:id/invites', auth, perUser(30), async (c) => {
    const data = await deps.service.listInvites(userIdOf(c), treeIdOf(c));
    return c.json({ success: true as const, data });
  });

  routes.post('/trees/:id/invites', auth, perUser(10), async (c) => {
    const raw: unknown = await c.req.json().catch(() => null);
    const parsed = inviteRoleSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ValidationError([{ field: 'role', message: 'Peran undangan harus editor atau viewer.' }]);
    }
    const data = await deps.service.createInvite(userIdOf(c), treeIdOf(c), parsed.data.role);
    return c.json({ success: true as const, data }, 201);
  });

  routes.delete('/trees/:id/invites/:token', auth, perUser(10), async (c) => {
    const data = await deps.service.revokeInvite(userIdOf(c), treeIdOf(c), tokenOf(c));
    return c.json({ success: true as const, data });
  });

  routes.post('/invites/:token/accept', auth, perUser(10), async (c) => {
    const data = await deps.service.acceptInvite(userIdOf(c), tokenOf(c));
    return c.json({ success: true as const, data });
  });

  routes.delete('/trees/:id/members/:userId', auth, perUser(10), async (c) => {
    const target = c.req.param('userId') ?? '';
    if (!target) {
      throw new ValidationError([{ field: 'userId', message: 'ID anggota tidak valid.' }]);
    }
    const data = await deps.service.revokeMember(userIdOf(c), treeIdOf(c), target);
    return c.json({ success: true as const, data });
  });

  return routes;
}
