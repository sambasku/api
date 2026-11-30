export type UserRole = 'root' | 'admin' | 'reviewer' | 'editor' | 'contributor';

/** Self-declare status bahasa Sambas (mobile#258). */
export type SpeakerStatus = 'native' | 'learner';

export const SPEAKER_STATUSES: readonly SpeakerStatus[] = ['native', 'learner'];

export function parseSpeakerStatus(raw: string | null | undefined): SpeakerStatus | null {
  if (raw === 'native' || raw === 'learner') return raw;
  return null;
}

/** Urutan kepentingan role (root tertinggi) - untuk derived field `role` deprecated di wire. */
export const ROLE_RANK: Record<UserRole, number> = {
  root: 5,
  admin: 4,
  reviewer: 3,
  editor: 2,
  contributor: 1,
};

/**
 * Role tertinggi dari array roles. Satu-satunya sumber nilai claim/field
 * `role` yang deprecated di wire - jangan duplikasi logika ini di tempat lain.
 * Array kosong fallback `contributor` (role paling rendah, paling terbatas).
 */
export function derivePrimaryRole(roles: UserRole[] | readonly string[]): UserRole {
  let best: UserRole = 'contributor';
  for (const r of roles) {
    if (r in ROLE_RANK && ROLE_RANK[r as UserRole] > ROLE_RANK[best]) best = r as UserRole;
  }
  return best;
}

// Entitas domain - murni TypeScript, tidak tahu Drizzle/HTTP
export interface User {
  id: string; // ULID
  username: string;
  /** Nama tampilan publik; awalnya = username, boleh diedit tanpa ganti username. */
  displayName: string;
  /** Bio publik opsional. */
  bio: string | null;
  /** Self-declare: penutur asli / pembelajar. Null = belum diisi. */
  speakerStatus: SpeakerStatus | null;
  /** Id kecamatan. Null = belum diisi. */
  regionId: string | null;
  /** Id desa. Null = belum diisi. Induknya harus `regionId`. */
  villageId: string | null;
  email: string;
  // Digit internasional tanpa '+', mis. 62899… / 6012… - null bila user skip saat register
  phone: string | null;
  // NULL untuk user OAuth-only (Section 23) - login password wajib menolaknya
  passwordHash: string | null;
  /** Semua role user (multi role, junction user_roles). Minimal satu. */
  roles: UserRole[];
  /** @deprecated Derived tertinggi dari roles (wire compat). Baca `roles`. */
  role: UserRole;
  isActive: boolean;
  canContribute: boolean;
  /** Mute sementara; null = tidak di-mute. */
  contributeMutedUntil: Date | null;
  emailVerified: boolean;
  /** Waktu email terverifikasi (kolom users). Null = belum terverifikasi. */
  emailVerifiedAt?: Date | null;
  /** Enrichment list admin (bukan kolom users): OTP terakhir, null = tidak ada. */
  otpCreatedAt?: Date | null;
  /** Enrichment list admin: kadaluarsa OTP terakhir. */
  otpExpiresAt?: Date | null;
  /** Waktu tap "Mengerti" di guide swipe halaman kontribusi; null = belum. */
  readContributionGuideAt: Date | null;
  /** Level terakhir yang sudah dinotifikasi / dilihat (default 1). */
  levelSeen: number;
  /** Opt-in pengingat streak. */
  notifyStreakReminder: boolean;
  /** Opt-in notifikasi naik level. */
  notifyLevelUp: boolean;
  /** Lencana peran publik: sponsor | verifier | mitra | null = default. */
  displayedRoleBadge: string | null;
  avatarUrl: string | null;
  avatarProvider: string | null;
  avatarProviderFileId: string | null;
  avatarSha: string | null;
  /** Anggota Tim Kami (kurasi). */
  isTeam: boolean;
  teamFullName?: string | null;
  teamAs: string | null;
  teamNote: string | null;
  teamSortOrder: number | null;
  /** Waktu terakhir ganti ke username baru (bukan reclaim). Null = belum pernah. */
  usernameChangedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
  deletedAt: Date | null; // soft delete - tidak boleh bisa login lagi
  /** Provider OAuth yang menaut (auth_identities), mis. ['google']. Kosong = onboard email/password. Hanya diisi list admin (bukan kolom users). */
  authProviders?: string[];
  /** Enrichment admin: punya sponsorship aktif. */
  isSponsor?: boolean;
}

export type NewUser = Pick<User, 'username' | 'email' | 'passwordHash' | 'phone'> & {
  emailVerified?: boolean;
  /** Default `['contributor']` bila diabaikan (registrasi publik). */
  roles?: UserRole[];
  /** Default DB aktif bila diabaikan. */
  isActive?: boolean;
  /**
   * Kandidat username berurutan (register/OAuth). Repo mencoba satu per satu
   * lewat insert-retry atas UNIQUE; kosong = hanya `username`, konflik 409.
   */
  usernameCandidates?: string[];
  /** Default = username bila diabaikan saat save. */
  displayName?: string;
  bio?: string | null;
};

export interface UserListFilter {
  q?: string;
  /** Filter user yang PUNYA role ini (multi role: EXISTS junction). */
  role?: UserRole;
  canContribute?: boolean;
  /** Filter status verifikasi email (admin: cari user yang mentok OTP). */
  emailVerified?: boolean;
  limit: number;
  cursor?: string;
}

export interface UserListResult {
  items: User[];
  nextCursor: string | null;
  hasMore: boolean;
}
