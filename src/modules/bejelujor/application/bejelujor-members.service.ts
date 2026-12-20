import { ForbiddenError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import { generateId } from '@/shared/utils/ulid';
import type { BejelujorCredentialGate } from './bejelujor-credential-gate';
import type { BejelujorSyncRepository } from '../infrastructure/bejelujor-sync.repository';

const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type InviteRole = 'editor' | 'viewer';

export interface BejelujorMembersServiceDeps {
  repo: BejelujorSyncRepository;
  credentialGate: BejelujorCredentialGate;
  now?: () => string;
  /** Base URL untuk path undangan (tanpa slash akhir). */
  publicBaseUrl?: string;
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  activityEvents?: RecordActivityEventUseCase;
}

export class BejelujorMembersService {
  private readonly repo: BejelujorSyncRepository;
  private readonly credentialGate: BejelujorCredentialGate;
  private readonly now: () => string;
  private readonly publicBaseUrl: string;
  private readonly inbox?: RecordInboxNotificationUseCase;
  private readonly notifyUser?: NotifyUserUseCase;
  private readonly activityEvents?: RecordActivityEventUseCase;

  constructor(deps: BejelujorMembersServiceDeps) {
    this.repo = deps.repo;
    this.credentialGate = deps.credentialGate;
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
        username: m.username && m.username !== 'anonim' ? m.username : null,
        display_name:
          (m.displayName && m.displayName.trim()) ||
          (m.username && m.username !== 'anonim' ? m.username : null),
        avatar_url: m.avatarUrl ?? null,
        linked_person_id: m.linkedPersonId ?? null,
      })),
    };
  }

  /**
   * Kaitkan person ke profil anggota aktif. Owner/editor saja. 1:1 per pohon.
   */
  async linkPerson(
    actorId: string,
    treeId: string,
    personId: string,
    targetUserId: string,
  ) {
    await this.requireEditor(treeId, actorId);
    if (!targetUserId.trim()) {
      throw new ValidationError([{ field: 'user_id', message: 'ID anggota wajib diisi.' }]);
    }
    const person = await this.repo.findPerson(treeId, personId);
    if (!person || person.deletedAt) {
      throw new NotFoundError('PERSON_NOT_FOUND', 'Orang di silsilah tidak ditemukan.');
    }
    const target = await this.repo.findMembership(treeId, targetUserId);
    if (!target) {
      throw new ValidationError([
        {
          field: 'user_id',
          message: 'Hanya anggota aktif silsilah yang bisa dikaitkan ke profil.',
        },
      ]);
    }
    if (person.linkedUserId && person.linkedUserId !== targetUserId) {
      throw new ValidationError([
        {
          field: 'user_id',
          message: 'Orang ini sudah dikaitkan ke anggota lain. Lepas dulu ya.',
        },
      ]);
    }
    const existing = await this.repo.findPersonLinkedToUser(treeId, targetUserId);
    if (existing && existing.id !== personId) {
      throw new ValidationError([
        {
          field: 'user_id',
          message: 'Anggota ini sudah dikaitkan ke orang lain di silsilah.',
        },
      ]);
    }
    if (person.linkedUserId === targetUserId) {
      return {
        person_id: personId,
        user_id: targetUserId,
        rev: (await this.repo.findTree(treeId))?.rev ?? 0,
      };
    }
    const { rev } = await this.repo.setPersonLinkedUser({
      treeId,
      personId,
      linkedUserId: targetUserId,
      actorUserId: actorId,
      at: this.now(),
    });
    return { person_id: personId, user_id: targetUserId, rev };
  }

  async unlinkPerson(actorId: string, treeId: string, personId: string) {
    await this.requireEditor(treeId, actorId);
    const person = await this.repo.findPerson(treeId, personId);
    if (!person || person.deletedAt) {
      throw new NotFoundError('PERSON_NOT_FOUND', 'Orang di silsilah tidak ditemukan.');
    }
    if (!person.linkedUserId) {
      return { person_id: personId, user_id: null, rev: (await this.repo.findTree(treeId))?.rev ?? 0 };
    }
    const { rev } = await this.repo.setPersonLinkedUser({
      treeId,
      personId,
      linkedUserId: null,
      actorUserId: actorId,
      at: this.now(),
    });
    return { person_id: personId, user_id: null, rev };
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
        invitee_user_id: i.inviteeUserId ?? null,
        url: this.inviteUrl(i.token),
      })),
    };
  }

  /** Undangan terarah aktif untuk user yang login. */
  async listPendingInvites(userId: string) {
    const now = this.now();
    const rows = await this.repo.listPendingInvitesForUser(userId, now);
    return {
      invites: rows.map((i) => ({
        token: i.token,
        role: i.role,
        tree_id: i.treeId,
        tree_title: i.treeTitle?.trim() || 'silsilah',
        created_at: i.createdAt,
        expires_at: i.expiresAt,
        invited_by: {
          user_id: i.createdBy,
          username:
            i.inviterUsername && i.inviterUsername !== 'anonim'
              ? i.inviterUsername
              : null,
          display_name:
            (i.inviterDisplayName && i.inviterDisplayName.trim()) ||
            (i.inviterUsername && i.inviterUsername !== 'anonim'
              ? i.inviterUsername
              : null),
          avatar_url: i.inviterAvatarUrl ?? null,
        },
        url: this.inviteUrl(i.token),
      })),
    };
  }

  async createInvite(
    userId: string,
    treeId: string,
    role: InviteRole,
    username?: string | null,
  ) {
    await this.requireOwner(treeId, userId);
    if (role !== 'editor' && role !== 'viewer') {
      throw new ValidationError([{ field: 'role', message: 'Peran undangan harus editor atau viewer.' }]);
    }
    let inviteeUserId: string | null = null;
    const handle = username?.trim().replace(/^@/, '').toLowerCase() ?? '';
    if (handle) {
      const target = await this.repo.findPublicUserByUsername(handle);
      if (!target) {
        throw new NotFoundError('USER_NOT_FOUND', 'Username tidak ditemukan.');
      }
      if (target.id === userId) {
        throw new ValidationError([
          { field: 'username', message: 'Kamu tidak bisa mengundang diri sendiri.' },
        ]);
      }
      const tree = await this.repo.findTree(treeId);
      if (tree?.ownerUserId === target.id) {
        throw new ValidationError([
          { field: 'username', message: 'Orang itu sudah pemilik silsilah ini.' },
        ]);
      }
      const membership = await this.repo.findMembership(treeId, target.id);
      if (membership) {
        throw new ValidationError([
          { field: 'username', message: 'Orang itu sudah anggota silsilah ini.' },
        ]);
      }
      const pending = await this.repo.findActiveDirectedInvite(treeId, target.id);
      if (pending) {
        throw new ValidationError([
          {
            field: 'username',
            message: 'Undangan untuk orang itu sudah ada. Cabut dulu atau tunggu kedaluwarsa.',
          },
        ]);
      }
      inviteeUserId = target.id;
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
      inviteeUserId,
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
    if (inviteeUserId) {
      await this.notifyInviteReceived(userId, treeId, title, inviteeUserId, token);
    }
    return {
      token,
      role,
      expires_at: expiresAt,
      url: this.inviteUrl(token),
      invitee_user_id: inviteeUserId,
    };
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
    if (invite.inviteeUserId && invite.inviteeUserId !== userId) {
      throw new ForbiddenError(
        'INVITE_NOT_FOR_YOU',
        'Undangan ini ditujukan ke akun lain.',
      );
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
    // Undangan terarah sekali pakai setelah accept.
    if (invite.inviteeUserId) {
      await this.repo.revokeInvite(token, now);
    }
    return {
      tree_id: invite.treeId,
      role: invite.role,
      my_role: invite.role,
    };
  }

  async declineInvite(userId: string, token: string) {
    const invite = await this.repo.findInvite(token);
    if (!invite || invite.revokedAt) {
      throw new NotFoundError('INVITE_NOT_FOUND', 'Undangan tidak ditemukan atau sudah dicabut.');
    }
    if (!invite.inviteeUserId || invite.inviteeUserId !== userId) {
      throw new ForbiddenError(
        'INVITE_NOT_FOR_YOU',
        'Hanya penerima undangan yang bisa menolak.',
      );
    }
    const ok = await this.repo.revokeInvite(token, this.now());
    if (!ok) throw new NotFoundError('INVITE_NOT_FOUND', 'Undangan tidak ditemukan atau sudah dicabut.');
    return { token };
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
    const at = this.now();
    const ok = await this.repo.revokeMember(treeId, targetUserId, at);
    if (!ok) throw new NotFoundError('MEMBER_NOT_FOUND', 'Anggota tidak ditemukan.');
    await this.repo.clearPersonLinksForUser(treeId, targetUserId, userId, at);
    await this.notifyRevoked(userId, treeId, membership.title, targetUserId);
    return { user_id: targetUserId };
  }

  async transferOwnership(
    actorId: string,
    treeId: string,
    newOwnerUserId: string,
    credentials: { password?: string | null; appleAuthorizationCode?: string | null },
  ) {
    const membership = await this.requireOwner(treeId, actorId);
    const tree = await this.repo.findTree(treeId);
    if (!tree || tree.deletedAt) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    if (tree.ownerUserId !== actorId) {
      throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya pemilik yang bisa menyerahkan silsilah.');
    }

    const target = newOwnerUserId.trim();
    if (!target) {
      throw new ValidationError([{ field: 'new_owner_user_id', message: 'Penerima wajib dipilih.' }]);
    }
    if (target === actorId) {
      throw new ForbiddenError('SAME_USER', 'Kamu sudah pemilik silsilah ini.');
    }

    const targetMembership = await this.repo.findMembership(treeId, target);
    if (!targetMembership) {
      throw new ValidationError([
        {
          field: 'new_owner_user_id',
          message: 'Penerima harus anggota aktif silsilah ini.',
        },
      ]);
    }
    if (targetMembership.role === 'owner') {
      throw new ForbiddenError('ALREADY_OWNER', 'Orang itu sudah pemilik silsilah ini.');
    }

    await this.credentialGate.assert(actorId, credentials);

    const now = this.now();
    const ok = await this.repo.transferTreeOwnership(treeId, actorId, target, now);
    if (!ok) {
      throw new NotFoundError('TRANSFER_FAILED', 'Serah pemilik gagal. Coba lagi.');
    }

    await this.notifyOwnershipTransferred(actorId, treeId, membership.title, target);

    return { new_owner_user_id: target, my_role: 'editor' as const };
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

  private async requireEditor(treeId: string, userId: string) {
    const membership = await this.requireMember(treeId, userId);
    if (membership.role !== 'owner' && membership.role !== 'editor') {
      throw new ForbiddenError(
        'FORBIDDEN_ROLE',
        'Hanya pemilik atau editor yang bisa mengkaitkan profil.',
      );
    }
    return membership;
  }

  private async notifyOwnershipTransferred(
    actorId: string,
    treeId: string,
    title: string,
    newOwnerUserId: string,
  ): Promise<void> {
    const path = `/bejelujor/${treeId}`;
    if (this.inbox) {
      await this.inbox.execute({
        userId: newOwnerUserId,
        actorId,
        type: 'bejelujor_ownership_transferred',
        targetKind: 'bejelujor_tree',
        targetId: treeId,
        actionKind: 'bejelujor_tree',
        actionValue: path,
        title: 'Kamu jadi pemilik silsilah',
        body: `Pemilik menyerahkan silsilah "${title}" ke kamu. Kamu bisa kelola anggota dan undangan.`,
      });
    }
    if (this.notifyUser) {
      try {
        await this.notifyUser.execute({
          userId: newOwnerUserId,
          actorId,
          title: 'Kamu jadi pemilik silsilah',
          body: `Kamu jadi pemilik silsilah "${title}".`,
          data: {
            target_kind: 'bejelujor_tree',
            target_id: treeId,
            action_kind: 'bejelujor_tree',
            action_value: path,
          },
        });
      } catch {
        // Best-effort.
      }
    }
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

  private async notifyInviteReceived(
    actorId: string,
    treeId: string,
    title: string,
    inviteeUserId: string,
    token: string,
  ): Promise<void> {
    const path = `/bejelujor/invite/${token}`;
    if (this.inbox) {
      await this.inbox.execute({
        userId: inviteeUserId,
        actorId,
        type: 'bejelujor_invite_received',
        targetKind: 'bejelujor_tree',
        targetId: treeId,
        actionKind: 'bejelujor_tree',
        actionValue: path,
        title: 'Undangan silsilah',
        body: `Kamu diundang ke silsilah "${title}". Buka untuk terima atau tolak.`,
      });
    }
    if (this.notifyUser) {
      try {
        await this.notifyUser.execute({
          userId: inviteeUserId,
          actorId,
          title: 'Undangan silsilah',
          body: `Kamu diundang ke silsilah "${title}".`,
          data: {
            target_kind: 'bejelujor_tree',
            target_id: treeId,
            action_kind: 'bejelujor_tree',
            action_value: path,
          },
        });
      } catch {
        // Best-effort.
      }
    }
  }
}
