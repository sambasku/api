import { ForbiddenError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import { generateId } from '@/shared/utils/ulid';
import type { BejelujorSyncRepository } from '../infrastructure/bejelujor-sync.repository';

const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type InviteRole = 'editor' | 'viewer';

export interface BejelujorMembersServiceDeps {
  repo: BejelujorSyncRepository;
  now?: () => string;
  /** Base URL untuk path undangan (tanpa slash akhir). */
  publicBaseUrl?: string;
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  activityEvents?: RecordActivityEventUseCase;
}

export class BejelujorMembersService {
  private readonly repo: BejelujorSyncRepository;
  private readonly now: () => string;
  private readonly publicBaseUrl: string;
  private readonly inbox?: RecordInboxNotificationUseCase;
  private readonly notifyUser?: NotifyUserUseCase;
  private readonly activityEvents?: RecordActivityEventUseCase;

  constructor(deps: BejelujorMembersServiceDeps) {
    this.repo = deps.repo;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.publicBaseUrl = (deps.publicBaseUrl ?? 'https://sambasku.com').replace(/\/$/, '');
    this.inbox = deps.inbox;
    this.notifyUser = deps.notifyUser;
    this.activityEvents = deps.activityEvents;
  }

  async listMembers(userId: string, treeId: string) {
    await this.requireMember(treeId, userId);
    const members = await this.repo.listMembers(treeId);
    return {
      members: members.map((m) => ({
        user_id: m.userId,
        role: m.role,
        joined_at: m.joinedAt,
        invited_by: m.invitedBy,
      })),
    };
  }

  async listInvites(userId: string, treeId: string) {
    await this.requireOwner(treeId, userId);
    const invites = await this.repo.listInvites(treeId);
    return {
      invites: invites.map((i) => ({
        token: i.token,
        role: i.role,
        created_by: i.createdBy,
        created_at: i.createdAt,
        expires_at: i.expiresAt,
        url: this.inviteUrl(i.token),
      })),
    };
  }

  async createInvite(userId: string, treeId: string, role: InviteRole) {
    await this.requireOwner(treeId, userId);
    if (role !== 'editor' && role !== 'viewer') {
      throw new ValidationError([{ field: 'role', message: 'Peran undangan harus editor atau viewer.' }]);
    }
    const now = this.now();
    const token = generateId();
    const expiresAt = new Date(Date.parse(now) + INVITE_TTL_MS).toISOString();
    await this.repo.insertInvite({
      token,
      treeId,
      role,
      createdBy: userId,
      createdAt: now,
      expiresAt,
    });
    const membership = await this.repo.findMembership(treeId, userId);
    const title = membership?.title?.trim() || 'silsilah';
    await this.activityEvents?.safe({
      kind: 'bejelujor_member_invited',
      actorId: userId,
      targetId: treeId,
      dedupeKey: `bejelujor_member_invited:${treeId}:${token}`,
      payload: `Mengundang anggota ke silsilah "${title}"`,
    });
    return { token, role, expires_at: expiresAt, url: this.inviteUrl(token) };
  }

  async acceptInvite(userId: string, token: string) {
    const invite = await this.repo.findInvite(token);
    if (!invite || invite.revokedAt) {
      throw new NotFoundError('INVITE_NOT_FOUND', 'Undangan tidak ditemukan atau sudah dicabut.');
    }
    const now = this.now();
    if (Date.parse(invite.expiresAt) <= Date.parse(now)) {
      throw new ForbiddenError('INVITE_EXPIRED', 'Undangan sudah kedaluwarsa. Minta link baru ya.');
    }
    const tree = await this.repo.findTree(invite.treeId);
    if (!tree || tree.deletedAt) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    if (tree.ownerUserId === userId) {
      throw new ForbiddenError('ALREADY_OWNER', 'Kamu sudah pemilik silsilah ini.');
    }
    const existing = await this.repo.findMembership(invite.treeId, userId);
    if (existing?.role === 'owner') {
      throw new ForbiddenError('ALREADY_OWNER', 'Kamu sudah pemilik silsilah ini.');
    }
    await this.repo.upsertMember({
      treeId: invite.treeId,
      userId,
      role: invite.role,
      invitedBy: invite.createdBy,
      joinedAt: now,
    });
    return {
      tree_id: invite.treeId,
      role: invite.role,
      my_role: invite.role,
    };
  }

  async revokeInvite(userId: string, treeId: string, token: string) {
    await this.requireOwner(treeId, userId);
    const invite = await this.repo.findInvite(token);
    if (!invite || invite.treeId !== treeId) {
      throw new NotFoundError('INVITE_NOT_FOUND', 'Undangan tidak ditemukan.');
    }
    const ok = await this.repo.revokeInvite(token, this.now());
    if (!ok) throw new NotFoundError('INVITE_NOT_FOUND', 'Undangan tidak ditemukan.');
    return { token };
  }

  async revokeMember(userId: string, treeId: string, targetUserId: string) {
    const membership = await this.requireOwner(treeId, userId);
    if (targetUserId === userId) {
      throw new ForbiddenError('CANNOT_REVOKE_SELF', 'Pemilik tidak bisa mencabut dirinya sendiri.');
    }
    const tree = await this.repo.findTree(treeId);
    if (tree?.ownerUserId === targetUserId) {
      throw new ForbiddenError('CANNOT_REVOKE_OWNER', 'Pemilik silsilah tidak bisa dicabut.');
    }
    const ok = await this.repo.revokeMember(treeId, targetUserId, this.now());
    if (!ok) throw new NotFoundError('MEMBER_NOT_FOUND', 'Anggota tidak ditemukan.');
    await this.notifyRevoked(userId, treeId, membership.title, targetUserId);
    return { user_id: targetUserId };
  }

  private inviteUrl(token: string): string {
    return `${this.publicBaseUrl}/bejelujur/invite/${token}`;
  }

  private async requireMember(treeId: string, userId: string) {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    return membership;
  }

  private async requireOwner(treeId: string, userId: string) {
    const membership = await this.requireMember(treeId, userId);
    if (membership.role !== 'owner') {
      throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya pemilik yang bisa mengelola undangan.');
    }
    return membership;
  }

  private async notifyRevoked(
    actorId: string,
    treeId: string,
    title: string,
    targetUserId: string,
  ): Promise<void> {
    if (this.inbox) {
      await this.inbox.execute({
        userId: targetUserId,
        actorId,
        type: 'bejelujor_access_revoked',
        targetKind: 'bejelujor_tree',
        targetId: treeId,
        actionKind: 'bejelujor_tree',
        actionValue: '/bejelujor',
        title: 'Akses silsilah dicabut',
        body: `Aksesmu ke silsilah "${title}" dicabut pemilik. Salinan lokal di HP tidak ikut dihapus otomatis.`,
      });
    }
    if (this.notifyUser) {
      try {
        await this.notifyUser.execute({
          userId: targetUserId,
          actorId,
          title: 'Akses silsilah dicabut',
          body: `Aksesmu ke silsilah "${title}" dicabut.`,
          data: {
            target_kind: 'bejelujor_tree',
            target_id: treeId,
            action_kind: 'bejelujor_tree',
          },
        });
      } catch {
        // Best-effort.
      }
    }
  }
}
