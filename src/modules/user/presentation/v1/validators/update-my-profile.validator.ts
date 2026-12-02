import { z } from 'zod';
import {
  normalizeUsernameHandle,
  USERNAME_HANDLE_REGEX,
} from '@/modules/auth/application/utils/username-slug';

/** ULID 26 (PK regions) atau slug lama dari CDN regions.json. */
const REGION_REF =
  /^(?:[0-9A-HJKMNP-TV-Z]{26}|[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)$/;

function nullableRegionId(message: string) {
  return z
    .string()
    .trim()
    .max(64, message)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v))
    .refine((v) => v == null || REGION_REF.test(v), { message });
}

const USERNAME_FORMAT_MESSAGE =
  'Username tidak valid. Pakai 6-30 karakter (huruf a-z/A-Z, angka, titik, underscore), tanpa titik/underscore beruntun.';

export const updateMyProfileSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1, 'Username wajib diisi')
      .max(64, USERNAME_FORMAT_MESSAGE)
      .optional()
      .transform((v) => (v === undefined ? undefined : normalizeUsernameHandle(v)))
      .refine((v) => v === undefined || USERNAME_HANDLE_REGEX.test(v), {
        message: USERNAME_FORMAT_MESSAGE,
      }),
    display_name: z
      .string()
      .trim()
      .min(1, 'Nama tampilan wajib diisi')
      .max(100, 'Nama tampilan maksimal 100 karakter')
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, 'Bio maksimal 500 karakter')
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    speaker_status: z
      .enum(['native', 'learner'], {
        message: 'Pilih penutur asli atau sedang belajar',
      })
      .nullable()
      .optional(),
    region_id: nullableRegionId('Kecamatan tidak valid. Pilih ulang dari daftar.'),
    village_id: nullableRegionId('Desa tidak valid. Pilih ulang dari daftar.'),
    // Guide sekali jalan: hanya boleh true, tidak bisa di-reset ke belum baca.
    // #98: mobile (json_serializable) selalu ikut mengirim key ini - null saat
    // tak diisi → terima null sebagai "tidak diubah", bukan 422.
    has_read_contribution_guide: z
      .literal(true)
      .nullable()
      .optional()
      .transform((v) => v ?? undefined),
    notify_streak_reminder: z.boolean().optional(),
    notify_level_up: z.boolean().optional(),
    displayed_role_badge: z
      .enum(['sponsor', 'verifier', 'mitra'], {
        message: 'Pilih lencana sponsor, verifikator, atau mitra',
      })
      .nullable()
      .optional(),
  })
  .refine(
    (body) =>
      body.username !== undefined ||
      body.display_name !== undefined ||
      body.bio !== undefined ||
      body.speaker_status !== undefined ||
      body.has_read_contribution_guide !== undefined ||
      body.region_id !== undefined ||
      body.village_id !== undefined ||
      body.notify_streak_reminder !== undefined ||
      body.notify_level_up !== undefined ||
      body.displayed_role_badge !== undefined,
    {
      message:
        'Minimal satu field profil atau preferensi notifikasi harus diisi',
    },
  );

export const usernameAvailabilityQuerySchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Username wajib diisi')
    .max(64, USERNAME_FORMAT_MESSAGE),
});

export const usernameAvailabilityResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    username: z.string(),
    status: z.enum([
      'available',
      'current',
      'invalid',
      'reserved',
      'taken',
      'reclaimable',
    ]),
  }),
});

export type UpdateMyProfileBody = z.infer<typeof updateMyProfileSchema>;

export const myProfileResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    username: z.string(),
    display_name: z.string(),
    bio: z.string().nullable(),
    speaker_status: z.enum(['native', 'learner']).nullable(),
    region_id: z.string().nullable(),
    village_id: z.string().nullable(),
    avatar_url: z.string().url().nullable(),
    has_read_contribution_guide: z.boolean(),
    /** True bila user belum setujui terms/privacy versi aktif. */
    requires_consent: z.boolean(),
    username_changed_at: z.string().datetime().nullable(),
    username_change_allowed_at: z.string().datetime().nullable(),
    username_change_cooldown_days: z.number().int().positive(),
  }),
});

export const usernameHistoryResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(
      z.object({
        old_username: z.string(),
        new_username: z.string(),
        changed_at: z.string().datetime(),
        hold_until: z.string().datetime(),
        can_reclaim: z.boolean(),
      }),
    ),
  }),
});
