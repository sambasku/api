import type {
  NewUser,
  SpeakerStatus,
  User,
  UserListFilter,
  UserListResult,
  UserRole,
} from '../entities/user.entity';

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  findByPhone(phone: string): Promise<User | null>;
  /**
   * Batch mention: satu query `IN` (bukan N x findByUsername). Hanya user
   * aktif dan belum soft-delete; kolom minimal tanpa email/phone/hash.
   */
  findMentionableByUsernames(
    usernames: string[],
  ): Promise<Array<{ id: string; username: string; displayName: string }>>;
  /** Voice room summary: satu query IN, kolom kartu publik saja. */
  findVoiceRoomCardsByIds(
    ids: string[],
  ): Promise<
    Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
    }>
  >;
  save(user: NewUser): Promise<User>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
  markEmailVerified(id: string): Promise<void>;
  list(filter: UserListFilter): Promise<UserListResult>;
  /** ID user aktif (is_active, belum soft-delete) yang punya salah satu role. */
  listActiveIdsByRoles(roles: UserRole[]): Promise<string[]>;
  /** Ganti seluruh set role user (replace). Minimal satu role. */
  setRoles(id: string, roles: UserRole[]): Promise<void>;
  setCanContribute(id: string, canContribute: boolean): Promise<boolean>;
  setContributeMutedUntil(id: string, mutedUntil: Date | null): Promise<boolean>;
  setIsActive(id: string, isActive: boolean): Promise<boolean>;
  /**
   * Snapshot gate UGC: isActive, canContribute, contributeMutedUntil.
   * null jika user tidak ketemu.
   */
  getContributeGate(id: string): Promise<{
    isActive: boolean;
    canContribute: boolean;
    contributeMutedUntil: Date | null;
  } | null>;
  updatePhone(id: string, phone: string): Promise<void>;
  updateAvatar(
    id: string,
    data: {
      avatarUrl: string;
      avatarProvider: string;
      avatarProviderFileId: string;
      avatarSha: string;
    },
  ): Promise<void>;
  clearAvatar(id: string): Promise<void>;
  updateProfile(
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
  ): Promise<User>;
  /** Kurasi Tim Kami (admin). */
  updateTeam(
    id: string,
    data: {
      isTeam?: boolean;
      teamFullName?: string | null;
      teamAs?: string | null;
      teamNote?: string | null;
      teamSortOrder?: number | null;
    },
  ): Promise<User | null>;
}
