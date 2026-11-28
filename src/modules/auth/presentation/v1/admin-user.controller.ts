import type { Context } from 'hono';
import type { ListAdminUsersUseCase } from '../../application/use-cases/list-admin-users.use-case';
import type { UpdateUserRoleUseCase } from '../../application/use-cases/update-user-role.use-case';
import type { SetCanContributeUseCase } from '../../application/use-cases/set-can-contribute.use-case';
import type { CreateAdminUserUseCase } from '../../application/use-cases/create-admin-user.use-case';
import type { SetUserActiveUseCase } from '../../application/use-cases/set-user-active.use-case';
import type { AdminVerifyEmailUseCase } from '../../application/use-cases/admin-verify-email.use-case';
import type { ListUserAbuseEventsUseCase } from '../../application/use-cases/list-user-abuse-events.use-case';
import type { User, UserRole } from '../../domain/entities/user.entity';
import type { AppVariables } from '@/shared/types';
import type {
  CreateAdminUserBody,
  ListAdminUsersQuery,
  UpdateUserRoleBody,
} from './validators/admin-users.validator';

type AdminCtx = Context<{ Variables: AppVariables }>;

export class AdminUsersController {
  constructor(
    private readonly deps: {
      list: ListAdminUsersUseCase;
      updateRole: UpdateUserRoleUseCase;
      setCanContribute: SetCanContributeUseCase;
      createUser: CreateAdminUserUseCase;
      setActive: SetUserActiveUseCase;
      verifyEmail: AdminVerifyEmailUseCase;
      listAbuseEvents: ListUserAbuseEventsUseCase;
      updateTeam: (id: string, data: {
        isTeam?: boolean;
        teamFullName?: string | null;
        teamAs?: string | null;
        teamNote?: string | null;
        teamSortOrder?: number | null;
      }) => Promise<User | null>;
      setUserSponsor: (userId: string, isSponsor: boolean) => Promise<{
        isSponsor: boolean;
        sponsorshipId: string | null;
      }>;
      listActiveSponsorUserIds: (userIds: string[]) => Promise<Set<string>>;
    },
  ) {}

  private toWire(u: User) {
    return {
      id: u.id,
      username: u.username,
      display_name: u.displayName,
      email: u.email,
      phone: u.phone,
      roles: u.roles,
      role: u.role,
      avatar_url: u.avatarUrl,
      auth_providers: u.authProviders ?? [],
      is_active: u.isActive,
      can_contribute: u.canContribute,
      contribute_muted_until: u.contributeMutedUntil
        ? u.contributeMutedUntil.toISOString()
        : null,
      email_verified: u.emailVerified,
      email_verified_at: u.emailVerifiedAt ? u.emailVerifiedAt.toISOString() : null,
      is_team: u.isTeam,
      team_full_name: u.teamFullName ?? null,
      team_as: u.teamAs,
      team_note: u.teamNote,
      team_sort_order: u.teamSortOrder,
      is_sponsor: u.isSponsor ?? false,
      // Enrichment admin: OTP terakhir (list admin saja; default null).
      otp:
        u.otpCreatedAt && u.otpExpiresAt
          ? { created_at: u.otpCreatedAt.toISOString(), expires_at: u.otpExpiresAt.toISOString() }
          : null,
      created_at: u.createdAt.toISOString(),
      updated_at: u.updatedAt ? u.updatedAt.toISOString() : null,
    };
  }

  async list(c: AdminCtx, query: ListAdminUsersQuery) {
    const { items, meta } = await this.deps.list.execute({
      q: query.q,
      role: query.role as UserRole | undefined,
      canContribute: query.can_contribute,
      emailVerified: query.email_verified,
      limit: query.limit,
      cursor: query.cursor,
    });

    const sponsorIds = await this.deps.listActiveSponsorUserIds(items.map((u) => u.id));
    return c.json({
      success: true as const,
      data: items.map((u) =>
        this.toWire({ ...u, isSponsor: sponsorIds.has(u.id) }),
      ),
      meta,
    });
  }

  async listAbuseEvents(
    c: AdminCtx,
    targetId: string,
    query: { limit: number; cursor?: string },
  ) {
    const { items, nextCursor, hasMore } = await this.deps.listAbuseEvents.execute({
      userId: targetId,
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: items.map((e) => ({
        id: e.id,
        signal: e.signal,
        weight: e.weight,
        entity_type: e.entityType,
        entity_id: e.entityId,
        meta: e.meta,
        created_at: e.createdAt.toISOString(),
      })),
      meta: {
        limit: query.limit,
        next_cursor: nextCursor,
        has_more: hasMore,
      },
    });
  }

  async updateRole(
    c: AdminCtx,
    targetId: string,
    body: UpdateUserRoleBody,
  ) {
    const user = c.get('user')!;
    const requestId = c.get('requestId') ?? null;

    const result = await this.deps.updateRole.execute({
      targetUserId: targetId,
      newRoles: body.roles as UserRole[],
      actorId: user.user_id,
      actorRoles: user.roles,
      requestId,
    });

    return c.json({ success: true as const, data: result });
  }

  async setCanContribute(c: AdminCtx, targetId: string, canContribute: boolean) {
    const user = c.get('user')!;
    const result = await this.deps.setCanContribute.execute({
      targetUserId: targetId,
      canContribute,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      success: true as const,
      data: {
        id: result.id,
        can_contribute: result.canContribute,
        contribute_muted_until: null,
      },
    });
  }

  async create(c: AdminCtx, body: CreateAdminUserBody) {
    const user = c.get('user')!;
    const created = await this.deps.createUser.execute({
      username: body.username,
      email: body.email,
      phone: body.phone,
      password: body.password,
      roles: body.roles,
      isActive: body.is_active,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: this.toWire(created) }, 201);
  }

  async setActive(c: AdminCtx, targetId: string, isActive: boolean) {
    const user = c.get('user')!;
    const result = await this.deps.setActive.execute({
      targetUserId: targetId,
      isActive,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: { id: result.id, is_active: result.isActive } });
  }

  async verifyEmail(c: AdminCtx, targetId: string) {
    const user = c.get('user')!;
    const result = await this.deps.verifyEmail.execute({
      targetUserId: targetId,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      success: true as const,
      data: {
        id: result.id,
        email_verified: true as const,
        email_verified_at: result.emailVerifiedAt.toISOString(),
      },
    });
  }

  async updateTeam(
    c: AdminCtx,
    targetId: string,
    body: {
      is_team?: boolean;
      team_full_name?: string | null;
      team_as?: string | null;
      team_note?: string | null;
      team_sort_order?: number | null;
    },
  ) {
    const updated = await this.deps.updateTeam(targetId, {
      isTeam: body.is_team,
      teamFullName: body.team_full_name,
      teamAs: body.team_as,
      teamNote: body.team_note,
      teamSortOrder: body.team_sort_order,
    });
    if (!updated) {
      return c.json(
        { success: false as const, error: { code: 'NOT_FOUND', message: 'User tidak ditemukan' } },
        404,
      );
    }
    return c.json({ success: true as const, data: this.toWire(updated) });
  }

  async setSponsor(c: AdminCtx, targetId: string, isSponsor: boolean) {
    const result = await this.deps.setUserSponsor(targetId, isSponsor);
    return c.json({
      success: true as const,
      data: {
        id: targetId,
        is_sponsor: result.isSponsor,
        sponsorship_id: result.sponsorshipId,
      },
    });
  }
}
