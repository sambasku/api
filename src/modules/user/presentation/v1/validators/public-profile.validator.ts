import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';

export const publicProfileParamsSchema = z.object({
  username: z.string().trim().min(1).max(100),
});

export const mentionSuggestQuerySchema = z.object({
  q: z.string().trim().min(2).max(30),
});

export const mentionSuggestItemSchema = z.object({
  id: opaqueId,
  username: z.string(),
  display_name: z.string(),
  avatar_url: z.string().url().nullable(),
});

export const mentionSuggestResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(mentionSuggestItemSchema),
  }),
});

export const publicProfileResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    user_id: opaqueId,
    username: z.string(),
    display_name: z.string(),
    bio: z.string().nullable(),
    speaker_status: z.enum(['native', 'learner']).nullable(),
    roles: z.array(z.string()).min(1),
    /** @deprecated Derived tertinggi dari roles (wire compat, baca roles). */
    role: z.string(),
    is_verifier: z.boolean(),
    is_sponsor: z.boolean(),
    sponsor_tier: z.enum(['perak', 'emas', 'intan', 'mustika']).nullable(),
    displayed_role_badge: z.enum(['sponsor', 'verifier', 'mitra']).nullable(),
    joined_at: z.string(),
    avatar_url: z.string().url().nullable(),
    stats: z.object({
      contributions_approved: z.number().int(),
      words_approved: z.number().int(),
      corrections_approved: z.number().int(),
      verifications_done: z.number().int(),
      comments_published: z.number().int(),
    }),
    leveling: z.object({
      points: z.number().int().nonnegative(),
      level: z.number().int().min(1).max(15),
      next_level_points: z.number().int().nonnegative().nullable(),
      title_code: z.string().min(1),
      exploration: z.number().int().nonnegative(),
      accuracy: z.number().int().nonnegative(),
      depth: z.number().int().nonnegative(),
      streak_days: z.number().int().nonnegative(),
      streak_active_today: z.boolean(),
    }),
    is_following: z.boolean(),
    followers_count: z.number().int().nonnegative(),
    following_count: z.number().int().nonnegative(),
    notify_bekesah: z.boolean().nullable(),
  }),
});

const profileExploreTypeSchema = z.enum([
  'place',
  'usaha',
  'cuisine',
  'event',
  'karya',
  'article',
  'tutur_adat',
  'community',
  'pantun',
  'layanan',
  'bejelujor',
]);

export const publicActivityQuerySchema = z
  .object({
    kind: z
      .enum([
        'kamus',
        'explore',
        'sosial',
        'bekesah',
        'contribution',
        'correction',
        'comment',
        'jinye',
      ])
      .optional()
      .transform((v) => (v === 'bekesah' ? 'sosial' : v)),
    explore_type: profileExploreTypeSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: opaqueId.optional(),
  })
  .superRefine((q, ctx) => {
    if (q.explore_type != null && q.kind !== 'explore') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'explore_type hanya boleh bersama kind=explore',
        path: ['explore_type'],
      });
    }
  });

export type PublicActivityQuery = z.infer<typeof publicActivityQuerySchema>;

export const publicActivityResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(
      z.object({
        id: z.string().length(26),
        kind: z.enum([
          'kamus',
          'explore',
          'sosial',
          'bekesah',
          'contribution',
          'correction',
          'comment',
          'jinye',
          'verification',
          'avatar_update',
        ]),
        occurred_at: z.string(),
        // Id navigasi tap (id kata, id Jinye, slug entitas, …); null = tanpa link.
        word_id: z.string().nullable(),
        target_type: z.string().nullable(),
        lemma: z.string().nullable(),
        summary: z.string(),
        visibility: z.enum(['public', 'owner_only']).optional(),
        preview_image_url: z.string().nullable().optional(),
      }),
    ),
  }),
  meta: z
    .object({
      limit: z.number().int(),
      next_cursor: z.string().nullable(),
      has_more: z.boolean(),
    })
    .optional(),
});

export const avatarUploadResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    avatar_url: z.string().url(),
  }),
});
