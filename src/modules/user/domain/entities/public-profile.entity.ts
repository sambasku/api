export interface PublicProfileStats {
  contributionsApproved: number;
  /** Usul kata disetujui (entity_type = 'word'). */
  wordsApproved: number;
  /** Perbaikan disetujui: semua entity_type selain 'word'. */
  correctionsApproved: number;
  verificationsDone: number;
  commentsPublished: number;
}

/** Leveling derived (docs/LEVELING_AND_STREAK_IMPLEMENT.md). */
export interface PublicProfileLeveling {
  points: number;
  level: number;
  nextLevelPoints: number | null;
  titleCode: string;
  exploration: number;
  accuracy: number;
  depth: number;
  streakDays: number;
  streakActiveToday: boolean;
}

export interface PublicProfile {
  /** ID publik - dipakai laporan/blokir dari klien. */
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  /** Self-declare: `native` | `learner` | null. */
  speakerStatus: 'native' | 'learner' | null;
  roles: string[];
  /** @deprecated Derived tertinggi dari roles (wire compat). */
  role: string;
  isVerifier: boolean;
  isSponsor: boolean;
  /** Tier sponsorship aktif; null bila bukan sponsor. */
  sponsorTier: 'perak' | 'emas' | 'intan' | 'mustika' | null;
  /** Preferensi lencana; null = default priority. */
  displayedRoleBadge: 'sponsor' | 'verifier' | 'mitra' | null;
  joinedAt: Date;
  avatarUrl: string | null;
  /** Bingkai profil aktif (reward `profile_border`); null = tanpa bingkai. */
  activeBorderUrl: string | null;
  /** Cara render border aktif: `image` | `lottie`. */
  activeBorderAssetKind: 'image' | 'lottie' | null;
  stats: PublicProfileStats;
  leveling: PublicProfileLeveling;
  /** Viewer sedang mengikuti profil ini. false bila anonim. */
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
  /** null bila viewer tidak mengikuti. */
  notifyBekesah: boolean | null;
}

/** Baris aman untuk SELECT publik: tanpa email/phone/hash/is_active. */
export interface PublicUserRow {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  /** Self-declare: `native` | `learner` | null. */
  speakerStatus: 'native' | 'learner' | null;
  roles: string[];
  /** @deprecated Derived tertinggi dari roles (wire compat). */
  role: string;
  joinedAt: Date;
  avatarUrl: string | null;
  /** Preferensi lencana peran publik. */
  displayedRoleBadge?: 'sponsor' | 'verifier' | 'mitra' | null;
  /** Bingkai profil aktif (reward `profile_border`); null = tanpa bingkai. */
  activeBorderUrl?: string | null;
  activeBorderAssetKind?: 'image' | 'lottie' | null;
}

/** Baris suggest mention (@username autocomplete). Kolom publik minimal. */
export interface MentionUserRow {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

/** Filter query GET /users/:username/activity (#562 chip utama). */
export type ProfileActivityChipFilter = 'kamus' | 'explore' | 'sosial';

/**
 * @deprecated Query app lama (Perbaikan/Komentar/Jinye/kontribusi) - masih diterima
 * satu release.
 */
export type LegacyProfileActivityFilter =
  | 'contribution'
  | 'correction'
  | 'comment'
  | 'jinye';

export type PublicProfileActivityFilter =
  | ProfileActivityChipFilter
  | LegacyProfileActivityFilter;

export type PublicActivityKind =
  | ProfileActivityChipFilter
  | LegacyProfileActivityFilter
  | 'bekesah'
  | 'verification'
  | 'avatar_update'
  | 'vote';

export interface PublicActivityItem {
  /** ULID sumber - dipakai sebagai cursor keyset (tidak dibocorkan ke response). */
  id: string;
  kind: PublicActivityKind;
  occurredAt: Date;
  wordId: string | null;
  lemma: string | null;
  summary: string;
  /** Navigasi mobile: selaras target.type feed beranda (mis. jinye saat kind=comment). */
  targetType: string | null;
  /** mobile#402: visibilitas per-item ('public' | 'owner_only'). */
  visibility?: 'public' | 'owner_only';
  /** Gambar grid Tujuman. Null untuk kind lain. */
  previewImageUrl?: string | null;
  /** #512: mode Tujuman (`daily` | `practice`). Null untuk kind lain. */
  mode?: 'daily' | 'practice' | null;
}

/** Halaman aktivitas (mode cursor): items + meta keyset. */
export interface PublicActivityPage {
  items: PublicActivityItem[];
  nextCursor: string | null;
  hasMore: boolean;
}
