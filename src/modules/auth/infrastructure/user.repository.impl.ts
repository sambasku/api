import { and, desc, eq, inArray, isNull, like, or, lt, sql } from 'drizzle-orm';
import { users, userRoles } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { NotFoundError, ConflictError } from '@/shared/errors/app-error';
import { isUniqueViolationOn, isUsernameHandleConstraint } from '@/shared/database/drizzle/sqlite-errors';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import type { UserRepository } from '../domain/repositories/user.repository';
import type { NewUser, SpeakerStatus, User, UserListFilter, UserRole } from '../domain/entities/user.entity';
import { derivePrimaryRole, parseSpeakerStatus } from '../domain/entities/user.entity';
import { filterAvailableUsernames } from './filter-available-usernames';

type UserRow = typeof users.$inferSelect;

/** Role milik sekumpulan user - 1 query, hindari N+1. */
async function loadRolesByUserIds(db: AppDatabase, ids: string[]): Promise<Map<string, UserRole[]>> {
  const map = new Map<string, UserRole[]>();
  if (ids.length === 0) return map;
  const rows = await db.select({ userId: userRoles.userId, role: userRoles.role }).from(userRoles).where(inArray(userRoles.userId, ids));
  for (const r of rows) {
    const list = map.get(r.userId) ?? [];
    list.push(r.role as UserRole);
    map.set(r.userId, list);
  }
  return map;
}

async function insertRoles(db: AppDatabase, userId: string, roles: UserRole[]): Promise<void> {
  if (roles.length === 0) return;
  await db.insert(userRoles).values(roles.map((role) => ({ userId, role }))).onConflictDoNothing();
}

function toEntity(row: UserRow, roles: UserRole[]): User {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName || row.username,
    bio: row.bio ?? null,
    speakerStatus: parseSpeakerStatus(row.speakerStatus),
    regionId: row.regionId ?? null,
    villageId: row.villageId ?? null,
    email: row.email,
    phone: row.phone,
    passwordHash: row.passwordHash,
    roles,
    // @deprecated wire compat - derived tertinggi, jangan simpan
    role: derivePrimaryRole(roles),
    isActive: row.isActive,
    canContribute: row.canContribute,
    contributeMutedUntil: row.contributeMutedUntil ?? null,
    emailVerified: row.emailVerified,
    emailVerifiedAt: row.emailVerifiedAt ?? null,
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
    usernameChangedAt: row.usernameChangedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  };
}

// Instance db di-inject lewat constructor - test bisa pakai testDb (Section 10)
export class UserRepositoryImpl implements UserRepository {
  constructor(private readonly db: AppDatabase) {}

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!row) return null;
    const roles = await loadRolesByUserIds(this.db, [row.id]);
    return toEntity(row, roles.get(row.id) ?? []);
  }

  async findByEmail(email: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!row) return null;
    const roles = await loadRolesByUserIds(this.db, [row.id]);
    return toEntity(row, roles.get(row.id) ?? []);
  }

  async findByUsername(username: string): Promise<User | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.username})`, username.toLowerCase()))
      .limit(1);
    if (!row) return null;
    const roles = await loadRolesByUserIds(this.db, [row.id]);
    return toEntity(row, roles.get(row.id) ?? []);
  }

  async findMentionableByUsernames(
    usernames: string[],
  ): Promise<Array<{ id: string; username: string; displayName: string }>> {
    const lowerUsernames = [...new Set(usernames.map((u) => u.toLowerCase()))];
    if (lowerUsernames.length === 0) return [];
    const rows = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(users)
      .where(
        and(
          inArray(sql`lower(${users.username})`, lowerUsernames),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      );
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.displayName?.trim() || r.username,
    }));
  }

  async findVoiceRoomCardsByIds(
    ids: string[],
  ): Promise<
    Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
    }>
  > {
    const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) return [];
    const rows = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(
        and(
          inArray(users.id, unique),
          eq(users.isActive, true),
          isNull(users.deletedAt),
        ),
      );
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.displayName?.trim() || r.username,
      avatarUrl: r.avatarUrl ?? null,
    }));
  }

  async findByPhone(phone: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.phone, phone)).limit(1);
    if (!row) return null;
    const roles = await loadRolesByUserIds(this.db, [row.id]);
    return toEntity(row, roles.get(row.id) ?? []);
  }

  async save(user: NewUser): Promise<User> {
    const { roles: newRoles, usernameCandidates, ...rest } = user;
    // Pre-check batch (1 SELECT) buang kandidat yang sudah dipakai, lalu
    // insert-retry UNIQUE sebagai arbiter race. Caller boleh kirim
    // `usernameCandidates` (register/OAuth); tanpa itu, konflik = 409.
    const candidates = [...new Set(usernameCandidates?.length ? usernameCandidates : [user.username])];
    const available = await filterAvailableUsernames(this.db, candidates);
    const tryList = available.length > 0 ? available : candidates;
    let row: UserRow | undefined;
    for (const candidate of tryList) {
      try {
        [row] = await this.db
          .insert(users)
          .values({
            ...rest,
            username: candidate,
            displayName: user.displayName ?? candidate,
            bio: user.bio ?? null,
          })
          .returning();
        break;
      } catch (err) {
        // Format pesan SQLite: kolom biasa "users.username", index ekspresi
        // "index 'users_username_lower_unique'" - 'username' mencakup keduanya.
        if (isUniqueViolationOn(err, 'users.email') || isUniqueViolationOn(err, 'users_email_unique')) {
          throw new ConflictError('EMAIL_ALREADY_EXISTS', 'Email sudah terdaftar');
        }
        // Trigger guard handle (app versi lama vs skema baru): coba kandidat
        // berikutnya, sama seperti konflik UNIQUE - jangan 500 unhandled.
        if (!isUniqueViolationOn(err, 'username') && !isUsernameHandleConstraint(err)) throw err;
        // username bentrok (race): coba kandidat berikutnya
      }
    }
    if (!row) {
      throw new ConflictError('USERNAME_ALREADY_EXISTS', 'Nama sudah dipakai');
    }
    const roles = newRoles ?? ['contributor'];
    await insertRoles(this.db, row.id, roles);
    return toEntity(row, roles);
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async markEmailVerified(id: string): Promise<void> {
    await this.db
      .update(users)
      .set({ emailVerified: true, emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async list(filter: UserListFilter): Promise<{ items: User[]; nextCursor: string | null; hasMore: boolean }> {
    const q = filter.q?.trim();
    // Query murni angka (08…/8…/+62…/62…) ikut cocokkan users.phone yang
    // tersimpan sebagai 62…; q teks biasa (mis. "budi2026") tidak memicu ini.
    const phoneDigits = q?.replace(/\D/g, '') ?? '';
    const phoneLike =
      q && /^\+?[\d\s-]{6,}$/.test(q)
        ? phoneDigits.startsWith('0')
          ? `62${phoneDigits.slice(1)}`
          : phoneDigits.startsWith('8')
            ? `62${phoneDigits}`
            : phoneDigits
        : null;
    const rows = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        bio: users.bio,
        regionId: users.regionId,
        villageId: users.villageId,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        canContribute: users.canContribute,
        contributeMutedUntil: users.contributeMutedUntil,
      emailVerified: users.emailVerified,
      emailVerifiedAt: users.emailVerifiedAt,
      readContributionGuideAt: users.readContributionGuideAt,
      levelSeen: users.levelSeen,
      notifyStreakReminder: users.notifyStreakReminder,
      notifyLevelUp: users.notifyLevelUp,
      lastSeenAt: users.lastSeenAt,
      avatarUrl: users.avatarUrl,
      avatarProvider: users.avatarProvider,
      avatarProviderFileId: users.avatarProviderFileId,
      avatarSha: users.avatarSha,
      isTeam: users.isTeam,
      teamFullName: users.teamFullName,
      teamAs: users.teamAs,
      teamNote: users.teamNote,
      teamSortOrder: users.teamSortOrder,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
        // Di-select juga untuk cursor comparison walau tidak di-return ke user (deletedAt
        // tidak pernah tampil, tapi where exclude deleted).
        deletedAt: users.deletedAt,
        // Provider OAuth tertaut (auth_identities) - scalar subquery, tetap 1 query.
        // CATATAN: tulis `users.id` sebagai teks mentah, BUKAN ${users.id} - Drizzle
        // me-render interpolation jadi "id" unqualified yang ke-shadow ai.id di scope
        // subquery (auth_identities juga punya kolom id) sehingga subquery selalu null.
authProviders: sql<string | null>`(
SELECT group_concat(DISTINCT ai.provider) FROM auth_identities ai
WHERE ai.user_id = users.id AND ai.deleted_at IS NULL
)`,
// OTP verifikasi terakhir (email_verification_otps) - scalar subquery, tetap
// 1 query. Kolom timestamps mode 'timestamp' Drizzle menyimpan epoch DETIK;
// raw SQL max() melewati decoder Drizzle, jadi mapper bawah wajib kalikan 1000
// sebelum `new Date()` (JS Date pakai milidetik).
otpCreatedAt: sql<number | null>`(
SELECT max(o.created_at) FROM email_verification_otps o
WHERE o.user_id = users.id
)`,
otpExpiresAt: sql<number | null>`(
SELECT max(o.expires_at) FROM email_verification_otps o
WHERE o.user_id = users.id
)`,
        // Kolom baru migrasi 0086 - hadir supaya cast ke UserRow valid.
        activeBorderId: users.activeBorderId,
        // Kolom Jinye pin - wajib di select supaya cast ke UserRow valid.
        pinnedJinyeId: users.pinnedJinyeId,
      })
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          // Multi role: filter "punya role" via EXISTS junction.
          filter.role
            ? sql`EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = ${users.id} AND ur.role = ${filter.role})`
            : undefined,
      filter.canContribute === undefined ? undefined : eq(users.canContribute, filter.canContribute),
      // User sistem anonim tidak masuk daftar akun yang dihentikan.
      filter.canContribute === false ? sql`${users.id} != ${ANONIM_USER_ID}` : undefined,
      filter.emailVerified === undefined ? undefined : eq(users.emailVerified, filter.emailVerified),
          q
            ? or(
                like(sql`lower(${users.username})`, `%${q.toLowerCase()}%`),
              like(sql`lower(${users.email})`, `%${q.toLowerCase()}%`),
              phoneLike ? like(users.phone, `%${phoneLike}%`) : undefined,
            )
            : undefined,
          filter.cursor ? lt(sql`(${users.createdAt}, ${users.id})`, sql`(SELECT created_at, id FROM users WHERE id = ${filter.cursor})`) : undefined,
        ),
      )
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;
    const rolesMap = await loadRolesByUserIds(this.db, page.map((r) => r.id));

return {
items: page.map((r) => {
const entity = toEntity({ ...r, passwordHash: null } as unknown as UserRow, rolesMap.get(r.id) ?? []);
return {
...entity,
authProviders: r.authProviders ? r.authProviders.split(',') : [],
// Enrichment OTP admin: epoch DETIK dari scalar subquery -> Date (x1000 ke ms).
otpCreatedAt: r.otpCreatedAt != null ? new Date(r.otpCreatedAt * 1000) : null,
otpExpiresAt: r.otpExpiresAt != null ? new Date(r.otpExpiresAt * 1000) : null,
};
}),
      nextCursor: hasMore && page.length > 0 ? page[page.length - 1].id : null,
      hasMore,
    };
  }

  async listActiveIdsByRoles(roles: UserRole[]): Promise<string[]> {
    if (roles.length === 0) return [];
    const rows = await this.db
      .selectDistinct({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(
        and(
          isNull(users.deletedAt),
          eq(users.isActive, true),
          inArray(userRoles.role, roles),
        ),
      );
    return rows.map((r) => r.id);
  }

  async setCanContribute(id: string, canContribute: boolean): Promise<boolean> {
    if (id === ANONIM_USER_ID) return false;
    const [updated] = await this.db
      .update(users)
      .set({
        canContribute,
        // Izinkan lagi: bersihkan mute sementara supaya gate langsung terbuka.
        ...(canContribute ? { contributeMutedUntil: null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });
    return !!updated;
  }

  async setContributeMutedUntil(id: string, mutedUntil: Date | null): Promise<boolean> {
    if (id === ANONIM_USER_ID) return false;
    const [updated] = await this.db
      .update(users)
      .set({ contributeMutedUntil: mutedUntil, updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });
    return !!updated;
  }

  async getContributeGate(id: string): Promise<{
    isActive: boolean;
    canContribute: boolean;
    contributeMutedUntil: Date | null;
  } | null> {
    const [row] = await this.db
      .select({
        isActive: users.isActive,
        canContribute: users.canContribute,
        contributeMutedUntil: users.contributeMutedUntil,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!row || row.deletedAt) return null;
    return {
      isActive: row.isActive,
      canContribute: row.canContribute,
      contributeMutedUntil: row.contributeMutedUntil ?? null,
    };
  }

  async setIsActive(id: string, isActive: boolean): Promise<boolean> {
    if (id === ANONIM_USER_ID) return false;
    const [updated] = await this.db
      .update(users)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });
    return !!updated;
  }

  async setRoles(id: string, roles: UserRole[]): Promise<void> {
    const unique = [...new Set(roles)];
    if (unique.length === 0) {
      throw new NotFoundError('INVALID_ROLE', 'Minimal satu role');
    }
    const [updated] = await this.db
      .update(users)
      .set({ updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!updated) {
      throw new NotFoundError('USER_NOT_FOUND', `User ${id} tidak ditemukan`);
    }

    await this.db.delete(userRoles).where(eq(userRoles.userId, id));
    await insertRoles(this.db, id, unique);
  }

  async updatePhone(id: string, phone: string): Promise<void> {
    const [updated] = await this.db
      .update(users)
      .set({ phone, updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!updated) {
      throw new NotFoundError('USER_NOT_FOUND', `User ${id} tidak ditemukan`);
    }
  }

  async updateAvatar(
    id: string,
    data: {
      avatarUrl: string;
      avatarProvider: string;
      avatarProviderFileId: string;
      avatarSha: string;
    },
  ): Promise<void> {
    const [updated] = await this.db
      .update(users)
      .set({
        avatarUrl: data.avatarUrl,
        avatarProvider: data.avatarProvider,
        avatarProviderFileId: data.avatarProviderFileId,
        avatarSha: data.avatarSha,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!updated) {
      throw new NotFoundError('USER_NOT_FOUND', `User ${id} tidak ditemukan`);
    }
  }

  async clearAvatar(id: string): Promise<void> {
    const [updated] = await this.db
      .update(users)
      .set({
        avatarUrl: null,
        avatarProvider: null,
        avatarProviderFileId: null,
        avatarSha: null,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!updated) {
      throw new NotFoundError('USER_NOT_FOUND', `User ${id} tidak ditemukan`);
    }
  }

  async updateProfile(
    id: string,
    data: {
      username?: string;
      displayName?: string;
      bio?: string | null;
      speakerStatus?: SpeakerStatus | null;
      readContributionGuideAt?: Date;
      regionId?: string | null;
      villageId?: string | null;
      levelSeen?: number;
      notifyStreakReminder?: boolean;
      notifyLevelUp?: boolean;
      displayedRoleBadge?: string | null;
    },
  ): Promise<User> {
    let updated: UserRow | undefined;
    try {
      [updated] = await this.db
        .update(users)
        .set({
          ...(data.username !== undefined ? { username: data.username } : {}),
          ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
          ...(data.bio !== undefined ? { bio: data.bio } : {}),
          ...(data.speakerStatus !== undefined
            ? { speakerStatus: data.speakerStatus }
            : {}),
          ...(data.regionId !== undefined ? { regionId: data.regionId } : {}),
          ...(data.villageId !== undefined ? { villageId: data.villageId } : {}),
          ...(data.readContributionGuideAt !== undefined
            ? { readContributionGuideAt: data.readContributionGuideAt }
            : {}),
          ...(data.levelSeen !== undefined ? { levelSeen: data.levelSeen } : {}),
          ...(data.notifyStreakReminder !== undefined
            ? { notifyStreakReminder: data.notifyStreakReminder }
            : {}),
          ...(data.notifyLevelUp !== undefined
            ? { notifyLevelUp: data.notifyLevelUp }
            : {}),
          ...(data.displayedRoleBadge !== undefined
            ? { displayedRoleBadge: data.displayedRoleBadge }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .returning();
    } catch (err) {
      if (isUniqueViolationOn(err, 'username')) {
        throw new ConflictError('USERNAME_ALREADY_EXISTS', 'Nama sudah dipakai');
      }
      throw err;
    }

    if (!updated) {
      throw new NotFoundError('USER_NOT_FOUND', `User ${id} tidak ditemukan`);
    }
    const roles = await loadRolesByUserIds(this.db, [updated.id]);
    return toEntity(updated, roles.get(updated.id) ?? []);
  }

  async updateTeam(
    id: string,
    data: {
      isTeam?: boolean;
      teamFullName?: string | null;
      teamAs?: string | null;
      teamNote?: string | null;
      teamSortOrder?: number | null;
    },
  ): Promise<User | null> {
    if (id === ANONIM_USER_ID) return null;
    const [updated] = await this.db
      .update(users)
      .set({
        ...(data.isTeam !== undefined ? { isTeam: data.isTeam } : {}),
        ...(data.teamFullName !== undefined ? { teamFullName: data.teamFullName } : {}),
        ...(data.teamAs !== undefined ? { teamAs: data.teamAs } : {}),
        ...(data.teamNote !== undefined ? { teamNote: data.teamNote } : {}),
        ...(data.teamSortOrder !== undefined ? { teamSortOrder: data.teamSortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning();
    if (!updated) return null;
    const roles = await loadRolesByUserIds(this.db, [updated.id]);
    return toEntity(updated, roles.get(updated.id) ?? []);
  }
}
