import { and, eq, isNull } from 'drizzle-orm';
import { authIdentities, userRoles, users } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { isUniqueViolation, isUniqueViolationOn, isUsernameHandleConstraint } from '@/shared/database/drizzle/sqlite-errors';
import { ConflictError } from '@/shared/errors/app-error';
import { ROLE_RANK, derivePrimaryRole } from '../domain/entities/user.entity';
import type { NewUser, User } from '../domain/entities/user.entity';
import type { AuthIdentity, NewAuthIdentity } from '../domain/entities/auth-identity.entity';
import type {
  AuthIdentityRepository,
  CreateUserWithGoogleIdentityResult,
  NewGoogleIdentity,
} from '../domain/repositories/auth-identity.repository';
import { filterAvailableUsernames } from './filter-available-usernames';

type IdentityRow = typeof authIdentities.$inferSelect;
type UserRow = typeof users.$inferSelect;

function errHaystack(err: unknown): string {
  const e = err as { message?: string; cause?: { message?: string } };
  return `${e.message ?? ''} ${e.cause?.message ?? ''}`;
}

function providerAlreadyLinkedConflict(provider: string): ConflictError {
  if (provider === 'github') {
    return new ConflictError(
      'GITHUB_ALREADY_LINKED',
      'Akun GitHub ini sudah terhubung ke pengguna lain.',
    );
  }
  if (provider === 'facebook') {
    return new ConflictError(
      'FACEBOOK_ALREADY_LINKED',
      'Akun Facebook ini sudah terhubung ke pengguna lain.',
    );
  }
  if (provider === 'apple') {
    return new ConflictError(
      'APPLE_ALREADY_LINKED',
      'Akun Apple ini sudah terhubung ke pengguna lain.',
    );
  }
  return new ConflictError(
    'GOOGLE_ALREADY_LINKED',
    'Akun Google ini sudah terhubung ke pengguna lain.',
  );
}

async function loadRoles(db: AppDatabase, userId: string): Promise<User['roles']> {
  const rows = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, userId));
  return rows.map((r) => r.role as User['role']);
}

function toUserEntity(row: UserRow, roles: User['roles']): User {
  const sorted = [...roles].sort(
    (a, b) => ROLE_RANK[b] - ROLE_RANK[a],
  );
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName || row.username,
    bio: row.bio ?? null,
    speakerStatus:
      row.speakerStatus === 'native' || row.speakerStatus === 'learner'
        ? row.speakerStatus
        : null,
    regionId: row.regionId ?? null,
    villageId: row.villageId ?? null,
    email: row.email,
    phone: row.phone,
    passwordHash: row.passwordHash,
    roles: sorted,
    // @deprecated wire compat - derived tertinggi
    role: derivePrimaryRole(sorted),
    isActive: row.isActive,
    canContribute: row.canContribute,
    contributeMutedUntil: row.contributeMutedUntil ?? null,
    emailVerified: row.emailVerified,
    readContributionGuideAt: row.readContributionGuideAt ?? null,
    levelSeen: row.levelSeen ?? 1,
    notifyStreakReminder: row.notifyStreakReminder ?? true,
    notifyLevelUp: row.notifyLevelUp ?? true,
    displayedRoleBadge: row.displayedRoleBadge ?? null,
    avatarUrl: row.avatarUrl ?? null,
    avatarProvider: row.avatarProvider ?? null,
    avatarProviderFileId: row.avatarProviderFileId ?? null,
    avatarSha: row.avatarSha ?? null,
    isTeam: row.isTeam ?? false,
    teamFullName: row.teamFullName ?? null,
    teamAs: row.teamAs ?? null,
    teamNote: row.teamNote ?? null,
    teamSortOrder: row.teamSortOrder ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  };
}

function toIdentityEntity(row: IdentityRow): AuthIdentity {
  return {
    id: row.id,
    userId: row.userId,
    provider: row.provider,
    providerUserId: row.providerUserId,
    emailAtProvider: row.emailAtProvider,
    createdAt: row.createdAt,
    deletedAt: row.deletedAt,
    deletedBy: row.deletedBy,
  };
}

export class AuthIdentityRepositoryImpl implements AuthIdentityRepository {
  constructor(private readonly db: AppDatabase) {}

  async findByProvider(provider: string, providerUserId: string): Promise<AuthIdentity | null> {
    const [row] = await this.db
      .select()
      .from(authIdentities)
      .where(
        and(eq(authIdentities.provider, provider), eq(authIdentities.providerUserId, providerUserId)),
      )
      .limit(1);
    return row ? toIdentityEntity(row) : null;
  }

  async findActiveByUserAndProvider(userId: string, provider: string): Promise<AuthIdentity | null> {
    const [row] = await this.db
      .select()
      .from(authIdentities)
      .where(
        and(
          eq(authIdentities.userId, userId),
          eq(authIdentities.provider, provider),
          isNull(authIdentities.deletedAt),
        ),
      )
      .limit(1);
    return row ? toIdentityEntity(row) : null;
  }

  async listActiveByUserId(userId: string): Promise<AuthIdentity[]> {
    const rows = await this.db
      .select()
      .from(authIdentities)
      .where(and(eq(authIdentities.userId, userId), isNull(authIdentities.deletedAt)));
    return rows.map(toIdentityEntity);
  }

  async create(input: NewAuthIdentity): Promise<AuthIdentity> {
    const [row] = await this.db.insert(authIdentities).values(input).returning();
    return toIdentityEntity(row);
  }

  async link(userId: string, identity: NewGoogleIdentity): Promise<AuthIdentity> {
    const conflict = providerAlreadyLinkedConflict(identity.provider);
    const existing = await this.findByProvider(identity.provider, identity.providerUserId);

    if (existing) {
      if (!existing.deletedAt) {
        if (existing.userId === userId) return existing;
        throw conflict;
      }
      // Soft-deleted: restore hanya jika milik user yang sama
      if (existing.userId !== userId) {
        throw conflict;
      }
      const [restored] = await this.db
        .update(authIdentities)
        .set({
          deletedAt: null,
          deletedBy: null,
          emailAtProvider: identity.emailAtProvider,
        })
        .where(eq(authIdentities.id, existing.id))
        .returning();
      return toIdentityEntity(restored);
    }

    try {
      const [row] = await this.db
        .insert(authIdentities)
        .values({
          userId,
          provider: identity.provider,
          providerUserId: identity.providerUserId,
          emailAtProvider: identity.emailAtProvider,
        })
        .returning();
      return toIdentityEntity(row);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const raced = await this.findByProvider(identity.provider, identity.providerUserId);
      if (raced && !raced.deletedAt && raced.userId === userId) return raced;
      throw conflict;
    }
  }

  async unlink(userId: string, provider: string, deletedBy: string): Promise<AuthIdentity | null> {
    const active = await this.findActiveByUserAndProvider(userId, provider);
    if (!active) return null;

    const [row] = await this.db
      .update(authIdentities)
      .set({ deletedAt: new Date(), deletedBy })
      .where(eq(authIdentities.id, active.id))
      .returning();
    return row ? toIdentityEntity(row) : null;
  }

  async createUserWithGoogleIdentity(
    newUser: NewUser,
    identity: NewGoogleIdentity,
  ): Promise<CreateUserWithGoogleIdentityResult> {
    const { usernameCandidates, ...userValues } = newUser;
    const candidates = [...new Set(usernameCandidates?.length ? usernameCandidates : [newUser.username])];
    try {
      return await this.db.transaction(async (tx) => {
        // Pre-check batch di dalam tx, lalu insert-retry UNIQUE sebagai
        // arbiter race (Google/GitHub/Facebook/email pakai path ini).
        const available = await filterAvailableUsernames(tx, candidates);
        const tryList = available.length > 0 ? available : candidates;
        let userRow: UserRow | undefined;
        for (const candidate of tryList) {
          try {
            // OAuth path: emailVerified=true saat daftar → isi emailVerifiedAt
            // juga (welcome feed #47 / #285). Tanpa ini backfill skip user.
            const verifiedNow =
              userValues.emailVerified === true ? new Date() : undefined;
            [userRow] = await tx
              .insert(users)
              .values({
                ...userValues,
                username: candidate,
                displayName: newUser.displayName ?? candidate,
                bio: newUser.bio ?? null,
                ...(verifiedNow
                  ? { emailVerifiedAt: verifiedNow }
                  : {}),
              })
              .returning();
            break;
          } catch (err) {
          if (isUniqueViolationOn(err, 'users.email') || isUniqueViolationOn(err, 'users_email_unique')) {
            throw err;
          }
          // Trigger guard handle (app versi lama vs skema baru): coba kandidat
          // berikutnya, sama seperti konflik UNIQUE - jangan 500 unhandled.
          if (!isUniqueViolationOn(err, 'username') && !isUsernameHandleConstraint(err)) throw err;
          // username bentrok (race): coba kandidat berikutnya
          }
        }
        if (!userRow) {
          throw new ConflictError('USERNAME_ALREADY_EXISTS', 'Nama sudah dipakai');
        }
        // Wajib: tanpa baris user_roles, JWT roles=[] → verifyAccessToken
        // menolak (normalizeRoleClaims) → GET /users/me 401 meski login 200.
        // Samakan dengan UserRepository.save default ['contributor'].
        await tx.insert(userRoles).values({
          userId: userRow.id,
          role: 'contributor',
        });
        const [idRow] = await tx
          .insert(authIdentities)
          .values({
            userId: userRow.id,
            provider: identity.provider,
            providerUserId: identity.providerUserId,
            emailAtProvider: identity.emailAtProvider,
          })
          .returning();
        return {
          user: toUserEntity(userRow, ['contributor']),
          identity: toIdentityEntity(idRow),
          created: true,
        };
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;

      const haystack = errHaystack(err);
      if (haystack.includes('auth_identities_provider_uid_unique') || haystack.includes('provider_user_id')) {
        const existing = await this.findByProvider(identity.provider, identity.providerUserId);
        if (!existing) throw err;
        const [userRow] = await this.db
          .select()
          .from(users)
          .where(eq(users.id, existing.userId))
          .limit(1);
        if (!userRow) throw err;
        return { user: toUserEntity(userRow, await loadRoles(this.db, userRow.id)), identity: existing, created: false };
      }
      if (haystack.includes('users_email_unique') || haystack.includes('email')) {
        throw new ConflictError(
          'EMAIL_ALREADY_EXISTS',
          'Email sudah terdaftar. Masuk dengan password atau gunakan lupa password.',
        );
      }
      throw err;
    }
  }
}
