import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, uniqueIndex, index, primaryKey } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';

// Sesuai tabel `users` di DBML sumber
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey().$defaultFn(() => generateId()),
    // Wire register pakai field `name` - disimpan di username (login by email)
    username: text('username').notNull().unique(),
    // Nama tampilan publik (boleh diedit). Nilai awal = username (backfill + save).
    // default '' hanya untuk insert test lama; toEntity fallback ke username.
    displayName: text('display_name').notNull().default(''),
    // Bio publik opsional (edit profil).
    bio: text('bio'),
    /**
     * Self-declare status bahasa (mobile#258).
     * `native` = penutur asli; `learner` = sedang belajar; null = belum diisi.
     */
    speakerStatus: text('speaker_status'),
    /** Id kecamatan (`regions.id`). Null = belum diisi. */
    regionId: text('region_id'),
    /** Id desa (`regions.id`, parent = region_id). Null = belum diisi. */
    villageId: text('village_id'),
    email: text('email').notNull().unique(),
    // Digit internasional tanpa '+', mis. 62899…; NULL kalau user skip.
    phone: text('phone'),
    // NULLABLE (Section 23): user OAuth-only tidak punya password.
    passwordHash: text('password_hash'),
    // Role dipindah ke tabel junction `user_roles` (0052) - satu user bisa
    // pegang banyak role. Field `role` di wire API tetap dikirim (deprecated,
    // derived tertinggi dari roles).
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    // false = akun boleh masuk dan membaca, tetapi tidak boleh mengirim UGC tulis
    // (kata/media/usul ubah, komentar, diskusi). Admin "Hentikan kontribusi".
    canContribute: integer('can_contribute', { mode: 'boolean' }).notNull().default(true),
    /** Mute sementara dari policy abuse; null = tidak di-mute. */
    contributeMutedUntil: integer('contribute_muted_until', { mode: 'timestamp' }),
    emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
    /** Waktu akun terverifikasi (OTP sukses); null = belum / data lama. */
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp' }),
    /** Waktu user tap "Mengerti" di guide swipe halaman kontribusi; null = belum baca. */
    readContributionGuideAt: integer('read_contribution_guide_at', { mode: 'timestamp' }),
    // Avatar publik (GitHub sambasku/images). Null = belum set.
    avatarUrl: text('avatar_url'),
    avatarProvider: text('avatar_provider'),
    avatarProviderFileId: text('avatar_provider_file_id'),
    avatarSha: text('avatar_sha'),
    /**
     * Bingkai avatar aktif (`user_achievements.id`, reward `profile_border`).
     * Null = tanpa bingkai. Kolom sengaja tanpa `.references()` Drizzle:
     * `user_achievements` mereferensikan `users` (siklus import) - FK tetap
     * dibuat di migration SQL `0086_achievements.sql`.
     *
     * Kepemilikan border = baris `user_achievements`; kolom ini hanya
     * "yang sedang dipakai" (sinkron lintas perangkat).
     */
    activeBorderId: text('active_border_id'),
    /**
     * Jinye yang dipin di profil (max 1). Null = tidak ada pin.
     * FK ke `jinye` tanpa `.references()` Drizzle agar tidak siklus import
     * dengan schema jinye - FK dibuat di migration `0128_jinye_pin.sql`.
     */
    pinnedJinyeId: text('pinned_jinye_id'),
    /**
     * Waktu terakhir ganti ke username *baru* (bukan reclaim).
     * Null = belum pernah ganti; ganti pertama bebas (mobile#257).
     */
    usernameChangedAt: integer('username_changed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    /** Piggyback presence: di-touch dari request authenticated (throttle 5 mnt). */
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp' }),
    /**
     * Level terakhir yang sudah "dilihat"/dinotifikasi ke user.
     * GET /me membandingkan leveling.level vs kolom ini untuk push naik level.
     */
    levelSeen: integer('level_seen').notNull().default(1),
    /** Opt-out pengingat streak (cron). Default on. */
    notifyStreakReminder: integer('notify_streak_reminder', {
      mode: 'boolean',
    })
      .notNull()
      .default(true),
    /** Opt-out notifikasi naik level. Default on. */
    notifyLevelUp: integer('notify_level_up', { mode: 'boolean' })
      .notNull()
      .default(true),
    /**
     * Anggota Tim Kami (kurasi admin). true = tampil di GET /about/team.
     * `team_full_name` = nama lengkap tim (jika terisi, jadi nama utama di Tim Kami);
     * `team_as` = peran singkat; `team_note` = kontribusi (max 5 baris, newline).
     * `team_sort_order` = urutan tampil Tim Kami; null = belakangan.
     */
    isTeam: integer('is_team', { mode: 'boolean' }).notNull().default(false),
    teamFullName: text('team_full_name'),
    teamAs: text('team_as'),
    teamNote: text('team_note'),
    teamSortOrder: integer('team_sort_order'),
    /**
     * Lencana peran yang ditampilkan di nama publik.
     * null = default priority (sponsor > verifier > mitra).
     * Nilai: sponsor | verifier | mitra.
     */
    displayedRoleBadge: text('displayed_role_badge'),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('users_phone_unique').on(t.phone).where(sql`phone is not null`),
    index('users_last_seen_at_idx').on(t.lastSeenAt),
    index('users_is_team_idx').on(t.isTeam),
    index('users_speaker_status_idx').on(t.speakerStatus),
  ],
);

// Junction multi role (0052). PK composite (user_id, role) = satu role sekali
// per user; index user_id untuk attach saat load, index role untuk filter/list.
export const userRoles = sqliteTable(
  'user_roles',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.role] }),
    index('user_roles_user_id_idx').on(t.userId),
    index('user_roles_role_idx').on(t.role),
  ],
);
