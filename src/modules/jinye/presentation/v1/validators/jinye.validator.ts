import { z } from '@hono/zod-openapi';
import { opaqueId } from '@/shared/validation/id';
import { uploadCredentialsResponseSchema } from '@/modules/image/presentation/v1/validators/image.validator';
import { JINYE_STATUSES } from '@/shared/database/drizzle/schema/jinye.schema';
import { JINYE_REACTION_KINDS } from '@/shared/database/drizzle/schema/jinye-reactions.schema';

const imageInputSchema = z.object({
  url: z
    .string({ error: 'Alamat gambar tidak valid' })
    .trim()
    .url('Alamat gambar tidak valid'),
  provider_file_id: z
    .string({ error: 'Alamat gambar tidak valid' })
    .trim()
    .min(1, 'Alamat gambar tidak valid'),
});

export const jinyeUploadImageResponseSchema = z.object({
  data: z.object({
    url: z.string().url(),
    provider: z.string(),
    provider_file_id: z.string(),
    sha: z.string(),
  }),
});

export const jinyeUploadTokenQuerySchema = z.object({
  folder: z
    .string({ error: 'Folder upload tidak valid' })
    .trim()
    .refine((v) => v === '/jinye', { error: 'Folder upload tidak valid' }),
});

const jinyeHexColorSchema = z
  .string({ error: 'Warna tidak valid' })
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Warna tidak valid');

export const createJinyeBodySchema = z.object({
  body: z
    .string({ error: 'Teks tidak valid' })
    .max(500, 'Teks maksimal 500 karakter')
    .optional()
    .nullable(),
  images: z.array(imageInputSchema).max(4, 'Lampiran tidak boleh lebih dari 4 foto').optional(),
  /** Create voice-only: body/images boleh kosong; wajib segera POST /:id/audio. */
  has_pending_audio: z.boolean().optional(),
  canvas_color: jinyeHexColorSchema.optional().nullable(),
  text_color: jinyeHexColorSchema.optional().nullable(),
  ask_lemma: z
    .string({ error: 'Kata tidak valid' })
    .trim()
    .min(1, 'Tulis satu kata dulu ya.')
    .max(80, 'Kata maksimal 80 karakter')
    .refine((v) => !/[\r\n]/.test(v), 'Tulis satu kata, tanpa baris baru.')
    .optional()
    .nullable(),
});

export type CreateJinyeBody = z.infer<typeof createJinyeBodySchema>;

export { uploadCredentialsResponseSchema };

export const jinyeIdParamSchema = z.object({
  id: opaqueId,
});

export const listJinyeQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  user_id: opaqueId.optional(),
  /** Alternatif user_id: resolve ke id via username publik. */
  username: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional(),
  /** Jinye yang menaut lemma ini (link active / pending_correction). */
  word_id: opaqueId.optional(),
});

export type ListJinyeQuery = z.infer<typeof listJinyeQuerySchema>;

export const listJinyeCirclesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(50),
});
export type ListJinyeCirclesQuery = z.infer<typeof listJinyeCirclesQuerySchema>;

export const previewJinyeAskQuerySchema = z.object({
  lemma: z.string().trim().min(1).max(80),
});
export type PreviewJinyeAskQuery = z.infer<typeof previewJinyeAskQuerySchema>;

export const previewJinyeAskResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    found: z.boolean(),
    lemma: z.string(),
    status: z.string().nullable(),
    meanings: z.array(z.string()),
  }),
});

export const listJinyeViewersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
});
export type ListJinyeViewersQuery = z.infer<typeof listJinyeViewersQuerySchema>;

export const jinyeReactionKindSchema = z.enum(JINYE_REACTION_KINDS);
export type JinyeReactionKindBody = z.infer<typeof jinyeReactionKindSchema>;

export const jinyeReactionSummaryWireSchema = z.object({
  counts_by_kind: z.record(z.string(), z.number().int()),
  total: z.number().int(),
  my_kind: jinyeReactionKindSchema.nullable(),
});

export const putJinyeReactionBodySchema = z.object({
  kind: jinyeReactionKindSchema,
});
export type PutJinyeReactionBody = z.infer<typeof putJinyeReactionBodySchema>;

export const listJinyeReactorsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  kind: jinyeReactionKindSchema.optional(),
});
export type ListJinyeReactorsQuery = z.infer<typeof listJinyeReactorsQuerySchema>;

export const jinyeReactionSummaryResponseSchema = z.object({
  success: z.literal(true),
  data: jinyeReactionSummaryWireSchema,
});

export const jinyeReactorListResponseSchema = z.object({
  data: z.array(
    z.object({
      user_id: z.string(),
      username: z.string().nullable(),
      display_name: z.string().nullable(),
      avatar_url: z.string().nullable(),
      kind: jinyeReactionKindSchema,
      reacted_at: z.string(),
    }),
  ),
  meta: z.object({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const listAdminJinyeQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  status: z.enum(JINYE_STATUSES).optional(),
  username: z.string().trim().min(1).max(64).optional(),
});

export type ListAdminJinyeQuery = z.infer<typeof listAdminJinyeQuerySchema>;

/** Path `/admin/jinye/comments/:id/takedown` - hanya id komentar. */
export const adminJinyeCommentTakedownParamSchema = z.object({
  id: opaqueId,
});

export const listAdminJinyeResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(z.any()),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const adminJinyeItemResponseSchema = z.object({
  success: z.literal(true),
  data: z.any(),
});

export const adminJinyeOkResponseSchema = z.object({
  success: z.literal(true),
  data: z.null(),
});

const jinyeImageWireSchema = z.object({
  status: z.enum(['pending_review', 'published']),
  public_url: z.string().nullable(),
  content_warnings: z.array(z.string()),
  /** Hanya owner/admin saat staging. */
  url: z.string().optional(),
  provider_file_id: z.string().optional(),
});

const jinyeAudioWireSchema = z.object({
  audio_url: z.string().nullable(),
  audio_mime_type: z.string().nullable(),
  audio_duration_ms: z.number().nullable(),
});

export const jinyeItemSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  is_verifier: z.boolean(),
  is_sponsor: z.boolean(),
  sponsor_tier: z.enum(['perak', 'emas', 'intan', 'mustika']).nullable(),
  displayed_role_badge: z.enum(['sponsor', 'verifier', 'mitra']).nullable(),
  body: z.string().nullable(),
  canvas_color: z.string().nullable().optional(),
  text_color: z.string().nullable().optional(),
  images: z.array(jinyeImageWireSchema),
  audio: jinyeAudioWireSchema.nullable(),
  repost_of_id: z.string().nullable(),
  quote_body: z.string().nullable(),
  status: z.string(),
  comment_count: z.number().int(),
  repost_count: z.number().int(),
  upvotes: z.number().int(),
  downvotes: z.number().int(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
  is_edited: z.boolean(),
  is_pinned: z.boolean().optional(),
  ask_lemma: z.string().nullable().optional(),
  ask_word_id: z.string().nullable().optional(),
});

export const createJinyeResponseSchema = z.object({
  data: jinyeItemSchema,
});

export const listJinyeResponseSchema = z.object({
  data: z.array(jinyeItemSchema),
  meta: z.object({
    next_cursor: z.string().nullable(),
  }),
});

export const jinyeDetailResponseSchema = z.object({
  data: jinyeItemSchema.extend({
    lemma_links: z.array(z.any()).optional(),
    reaction_summary: jinyeReactionSummaryWireSchema.optional(),
    viewer_count: z.number().int().nonnegative().optional(),
    answers: z
      .array(
        z.object({
          comment_id: z.string(),
          user_id: z.string(),
          username: z.string().nullable(),
          display_name: z.string().nullable(),
          body: z.string(),
          word_id: z.string(),
          meaning_id: z.string(),
          is_verified: z.boolean(),
          status: z.string(),
        }),
      )
      .optional(),
    my_answer: z
      .object({
        count: z.number().int().positive(),
        verified_count: z.number().int().nonnegative(),
        pending_count: z.number().int().nonnegative(),
        rejected_count: z.number().int().nonnegative(),
      })
      .optional(),
  }),
});

const jinyeCircleSlideSchema = z.object({
  jinye_id: z.string(),
  created_at: z.string(),
  seen: z.boolean(),
});

export const jinyeCircleItemSchema = z.object({
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  jinye_id: z.string(),
  created_at: z.string(),
  thumb_url: z.string().nullable(),
  seen: z.boolean(),
  slides: z.array(jinyeCircleSlideSchema).optional(),
});

export const listJinyeCirclesResponseSchema = z.object({
  data: z.object({
    me: z
      .object({
        user_id: z.string(),
        username: z.string().nullable(),
        display_name: z.string().nullable(),
        avatar_url: z.string().nullable(),
        jinye_id: z.string().nullable(),
        created_at: z.string().nullable(),
        thumb_url: z.string().nullable(),
        seen: z.boolean(),
        slides: z.array(jinyeCircleSlideSchema).optional(),
      })
      .nullable(),
    items: z.array(jinyeCircleItemSchema),
  }),
});

export const deleteJinyeResponseSchema = z.object({
  data: z.object({ ok: z.literal(true) }),
});

export const createJinyeCommentBodySchema = z
  .object({
    body: z
      .string({ error: 'Teks tidak valid' })
      .max(500, 'Teks maksimal 500 karakter')
      .optional()
      .nullable(),
    parent_id: opaqueId.optional().nullable(),
    images: z
      .array(imageInputSchema)
      .max(4, 'Lampiran tidak boleh lebih dari 4 foto')
      .optional(),
    sticker_id: z
      .string({ error: 'Stiker tidak valid' })
      .trim()
      .min(1, 'Stiker tidak valid')
      .max(64, 'Stiker tidak valid')
      .nullish(),
    as_answer: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    const hasBody = (val.body?.trim().length ?? 0) > 0;
    const hasImages = (val.images?.length ?? 0) > 0;
    const hasSticker = Boolean(val.sticker_id?.trim());
    if (hasSticker && hasImages) {
      ctx.addIssue({
        code: 'custom',
        path: ['sticker_id'],
        message: 'Stiker tidak bisa digabung dengan foto',
      });
    }
    if (!hasBody && !hasImages && !hasSticker) {
      ctx.addIssue({
        code: 'custom',
        path: ['body'],
        message: 'Isi teks, foto, atau stiker dulu ya.',
      });
    }
  });

export type CreateJinyeCommentBody = z.infer<typeof createJinyeCommentBodySchema>;

export const updateJinyeCommentBodySchema = z.object({
  body: z
    .string({ error: 'Teks tidak valid' })
    .max(500, 'Teks maksimal 500 karakter'),
});
export type UpdateJinyeCommentBody = z.infer<typeof updateJinyeCommentBodySchema>;

export const jinyeCommentIdParamSchema = z.object({
  id: opaqueId,
  commentId: opaqueId,
});

export const jinyeViewerListResponseSchema = z.object({
  data: z.array(
    z.object({
      user_id: z.string(),
      username: z.string().nullable(),
      display_name: z.string().nullable(),
      avatar_url: z.string().nullable(),
      seen_at: z.string(),
    }),
  ),
  meta: z.object({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

const jinyeCommentWireBase = z.object({
  id: z.string(),
  jinye_id: z.string(),
  parent_id: z.string().nullable(),
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  is_verifier: z.boolean(),
  is_sponsor: z.boolean(),
  sponsor_tier: z.enum(['perak', 'emas', 'intan', 'mustika']).nullable(),
  displayed_role_badge: z.enum(['sponsor', 'verifier', 'mitra']).nullable(),
  body: z.string(),
  sticker_id: z.string().nullable(),
  images: z.array(jinyeImageWireSchema),
  status: z.string(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
  is_edited: z.boolean(),
  upvotes: z.number().int(),
  downvotes: z.number().int(),
});

// Wajib .openapi('JinyeComment') supaya zod-to-openapi pakai $ref,
// bukan expand rekursif tanpa batas (RangeError → /openapi.json 500 → Scalar kosong).
export const jinyeCommentWireSchema: z.ZodTypeAny = jinyeCommentWireBase
  .extend({
    replies: z.array(z.lazy(() => jinyeCommentWireSchema)).optional(),
  })
  .openapi('JinyeComment');

export const createJinyeCommentResponseSchema = z.object({
  data: jinyeCommentWireSchema,
});

export const listJinyeCommentsResponseSchema = z.object({
  data: z.array(jinyeCommentWireSchema),
});

export const deleteJinyeCommentResponseSchema = z.object({
  data: z.object({ ok: z.literal(true) }),
});

export const createJinyeLemmaLinkBodySchema = z.object({
  start: z.coerce.number().int().min(0),
  end: z.coerce.number().int().min(1),
  word_id: opaqueId,
  comment_id: opaqueId.optional().nullable(),
});
export type CreateJinyeLemmaLinkBody = z.infer<
  typeof createJinyeLemmaLinkBodySchema
>;

export const proposeJinyeLemmaCorrectionBodySchema = z.object({
  word_id: opaqueId,
});
export type ProposeJinyeLemmaCorrectionBody = z.infer<
  typeof proposeJinyeLemmaCorrectionBodySchema
>;

export const resolveJinyeLemmaCorrectionBodySchema = z.object({
  action: z.enum(['approve', 'reject']),
});
export type ResolveJinyeLemmaCorrectionBody = z.infer<
  typeof resolveJinyeLemmaCorrectionBodySchema
>;

export const jinyeLemmaLinkIdParamSchema = z.object({
  id: opaqueId,
  linkId: opaqueId,
});

export const jinyeLemmaLinkWireSchema = z.object({
  id: z.string(),
  jinye_id: z.string().nullable(),
  comment_id: z.string().nullable(),
  start: z.number().int(),
  end: z.number().int(),
  word_id: z.string(),
  lemma: z.string().nullable(),
  status: z.string(),
  source: z.string(),
  proposed_word_id: z.string().nullable(),
  proposed_lemma: z.string().nullable(),
  proposed_by: z.string().nullable(),
  created_at: z.string(),
});

export const jinyeLemmaLinkResponseSchema = z.object({
  data: jinyeLemmaLinkWireSchema,
});

export const listJinyeLemmaLinksResponseSchema = z.object({
  data: z.array(jinyeLemmaLinkWireSchema),
});

export const promoteJinyeAskAnswerBodySchema = z.object({
  body: z
    .string({ error: 'Teks tidak valid' })
    .max(500, 'Teks maksimal 500 karakter')
    .optional(),
});
export type PromoteJinyeAskAnswerBody = z.infer<
  typeof promoteJinyeAskAnswerBodySchema
>;

export const promoteJinyeAskAnswerResponseSchema = z.object({
  data: z.object({
    comment_id: z.string(),
    meaning_id: z.string(),
    word_id: z.string(),
    body: z.string(),
    is_verified: z.literal(true),
  }),
});

export const promoteJinyeExampleBodySchema = z.object({
  word_id: opaqueId,
  meaning_id: opaqueId.optional(),
  include_audio: z.boolean().optional(),
  target_sentence: z.string().trim().max(1000).optional(),
});
export type PromoteJinyeExampleBody = z.infer<
  typeof promoteJinyeExampleBodySchema
>;

export const promoteJinyeExampleResponseSchema = z.object({
  data: z.object({
    example_id: z.string(),
    word_audio_id: z.string().nullable(),
    status: z.string(),
    is_verified: z.boolean(),
  }),
});

export const promoteJinyeImageBodySchema = z.object({
  word_id: opaqueId,
  /** `public_url` foto Jinye yang dipilih (1 sampai 4). */
  image_urls: z
    .array(z.string().trim().url('Alamat foto tidak valid'))
    .min(1, 'Pilih minimal 1 foto')
    .max(4, 'Maksimal 4 foto'),
});
export type PromoteJinyeImageBody = z.infer<typeof promoteJinyeImageBodySchema>;

export const promoteJinyeImageResponseSchema = z.object({
  data: z.object({
    images: z.array(
      z.object({
        id: z.string(),
        url: z.string(),
        status: z.string(),
        is_verified: z.boolean(),
      }),
    ),
  }),
});

export const updateJinyeBodySchema = z.object({
  body: z
    .string({ error: 'Teks tidak valid' })
    .max(500, 'Teks maksimal 500 karakter'),
});
export type UpdateJinyeBody = z.infer<typeof updateJinyeBodySchema>;

export const jinyeEditHistoryResponseSchema = z.object({
  data: z.object({
    current: z.object({
      body: z.string(),
      updated_at: z.string().nullable(),
      is_edited: z.boolean(),
    }),
    revisions: z.array(
      z.object({
        body: z.string(),
        editor_id: z.string(),
        created_at: z.string(),
      }),
    ),
  }),
});

/** Sama bentuk wire OP edit-history. */
export const jinyeCommentEditHistoryResponseSchema =
  jinyeEditHistoryResponseSchema;

export const quoteJinyeBodySchema = z.object({
  quote_body: z
    .string({ error: 'Kutipan tidak valid' })
    .trim()
    .min(1, 'Tulis kutipan dulu ya.')
    .max(500, 'Kutipan maksimal 500 karakter'),
});
export type QuoteJinyeBody = z.infer<typeof quoteJinyeBodySchema>;

const isoOrNull = z.string().datetime({ offset: true }).nullable();

export const jinyeCreateQuotaWireSchema = z.object({
  available_at: isoOrNull,
  cooldown_seconds: z.number().int(),
  last_created_at: isoOrNull,
});

export const jinyeCreateQuotaResponseSchema = z.object({
  success: z.literal(true),
  data: jinyeCreateQuotaWireSchema,
});
