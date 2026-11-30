import { choiceId, choiceIdCompat, opaqueId, opaqueIdCompat } from '@/shared/validation/id';
import { z } from 'zod';
import {
  createWordBodySchema,
  variantRootRefine,
} from '@/modules/word/presentation/v1/validators/create-word.validator';
import { addPronunciationSchema, addWordImageSchema } from '@/modules/word/presentation/v1/validators/word-media.validator';

export const contributionStatusSchema = z.enum(['pending', 'approved', 'rejected', 'corrected']);
export const entityTypeSchema = z.enum([
  'word',
  'pronunciation',
  'word_image',
  'word_audio',
  'example',
  'meaning',
]);

export const listContributionsQuerySchema = z.object({
  status: contributionStatusSchema.optional(),
  entity_type: entityTypeSchema.optional(),
  action: z.string().trim().min(1).optional(),
  word_id: opaqueId.optional(),
  /** true = riwayat verifikasi milik user auth (bukan antrean global) */
  mine: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().trim().min(1).max(128).optional(),
  /**
   * true = acak isi halaman per user (mobile). Default false: console
   * verifikator tetap kronologis.
   */
  randomize: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  /** true = sembunyikan item yang user auth sudah skip (antrean mobile) */
  hide_skipped: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  /** true = hanya item yang user auth sudah skip (mobile #259: daftar dilewati) */
  skipped_only: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  /**
   * false = antrean pending tanpa urut priority_tier (badge hasPending).
   * Default true / omitted = urut tier #371.
   */
  priority_sort: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      return v === true || v === 'true' || v === '1';
    }),
});

export type ListContributionsQueryBody = z.infer<typeof listContributionsQuerySchema>;

const commentField = z.string().trim().max(2000).optional();
// true (default) = koreksi langsung tayang (published + verified);
// false = koreksi saja, entity tetap menunggu review (pending_review)
const publishField = z.boolean().default(true);

const imageDecisionSchema = z.object({
  image_id: opaqueId,
  decision: z.enum(['approve', 'reject'], { error: 'Pilih tayangkan atau jangan tayangkan' }),
});

export const approveContributionSchema = z
  .object({
    comment: commentField,
    /** Hanya usulan kata. Foto yang tidak disebut ikut ditayangkan. */
    image_decisions: z.array(imageDecisionSchema).max(10, 'Maksimal 10 foto').optional(),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [index, item] of (data.image_decisions ?? []).entries()) {
      if (seen.has(item.image_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['image_decisions', index, 'image_id'],
          message: 'Foto ini sudah ada di daftar keputusan',
        });
      }
      seen.add(item.image_id);
    }
  });

export type ApproveContributionBody = z.infer<typeof approveContributionSchema>;
export const rejectContributionSchema = z.object({
  comment: z.string().trim().min(1, 'Alasan penolakan wajib diisi').max(2000),
  /** spam = sinyal abuse otomatis ke penulis kontribusi. */
  reason_code: z.enum(['spam', 'other']).optional(),
});

// Koreksi - discriminated union pada entity_type. Varian 'word' memakai
// schema create-word minus status (replace semantics; pakai base object -
// `.omit()` tidak bisa pada schema ber-refine); varian anak subset field
// yang boleh dikoreksi verifikator.
const correctWordSchema = createWordBodySchema
  .omit({ status: true })
  .extend({
    entity_type: z.literal('word'),
    comment: commentField,
    publish: publishField,
  })
  .refine((d) => (d.images ?? []).filter((i) => i.is_primary).length <= 1, {
    message: 'Hanya satu gambar yang boleh is_primary',
    path: ['images'],
  })
  .superRefine(variantRootRefine); // 11: variasi ≠ lemma induk

export const correctContributionSchema = z.discriminatedUnion('entity_type', [
  correctWordSchema,
  addPronunciationSchema.extend({
    entity_type: z.literal('pronunciation'),
    comment: commentField,
    publish: publishField,
  }),
  addWordImageSchema.extend({
    entity_type: z.literal('word_image'),
    comment: commentField,
    publish: publishField,
  }),
  z.object({
    entity_type: z.literal('word_audio'),
    comment: commentField,
    publish: publishField,
    speaker_name: z.string().trim().max(255).nullable().optional(),
    dialect_id: choiceId('Dialek').nullable().optional(),
    is_primary: z.boolean().default(false),
  }),
  z.object({
    entity_type: z.literal('example'),
    comment: commentField,
    publish: publishField,
    source_sentence: z.string().trim().min(1, 'Contoh kalimat tidak boleh kosong'),
    target_sentence: z.string().optional(),
    source_type: z.enum(['native_speaker', 'book', 'corpus', 'interview', 'other']).optional(),
    notes: z.string().optional(),
  }),
  z.object({
    entity_type: z.literal('meaning'),
    comment: commentField,
    publish: publishField,
    word_class_id: choiceIdCompat('Kelas kata'),
    definition: z.string().trim().min(1, 'Definisi tidak boleh kosong'),
    translations: z
      .array(
        z.object({
          language_id: opaqueIdCompat,
          translation_text: z.string().trim().min(1, 'Terjemahan tidak boleh kosong'),
          translation_type: z.enum(['direct', 'descriptive', 'idiomatic']).default('direct'),
        }),
      )
      .min(1, 'Minimal harus ada 1 terjemahan'),
  }),
]);

export type CorrectContributionBody = z.infer<typeof correctContributionSchema>;

const contributionItemSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  contributor_username: z.string().nullable(),
  contributor_display_name: z.string().nullable(),
  entity_type: entityTypeSchema,
  entity_id: z.string(),
  action: z.string(),
  status: contributionStatusSchema,
  created_at: z.string(),
  word_lemma: z.string().nullable().optional(),
  search_miss_id: z.string().nullable().optional(),
  search_miss_term: z.string().nullable().optional(),
  search_miss_direction: z.enum(['lemma', 'translation']).nullable().optional(),
  reopened_by: z.string().nullable().optional(),
  review_status: contributionStatusSchema.nullable().optional(),
  review_comment: z.string().nullable().optional(),
  reviewed_at: z.string().nullable().optional(),
});

export const listContributionsResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(contributionItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

const reviewRowSchema = z.object({
  reviewer_id: z.string().nullable(),
  status: contributionStatusSchema,
  comment: z.string().nullable(),
  created_at: z.string(),
});

export const contributionDetailResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    contribution: contributionItemSchema,
    review: reviewRowSchema.nullable(),
    prior_reviews: z.array(reviewRowSchema).optional(),
    // payload polymorphic per entity_type - bentuknya didokumentasikan di
    // word detail / child + parent
    entity: z.any(),
  }),
});

export const reviewDecisionResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    contribution_id: z.string(),
    entity_type: entityTypeSchema,
    entity_id: z.string(),
    status: z.enum(['pending', 'approved', 'rejected', 'corrected']),
    is_corrected: z.boolean().optional(),
    reopened_by: z.string().nullable().optional(),
    /** Set saat makna digabung ke lemma published yang sudah ada (12-api §8) */
    merged_into_word_id: z.string().optional(),
  }),
});

export const mySubmissionKindSchema = z.enum(['contribution', 'suggestion']);

export const listMyContributionsQuerySchema = z.object({
  status: contributionStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: opaqueId.optional(),
});

export type ListMyContributionsQueryBody = z.infer<typeof listMyContributionsQuerySchema>;

export const mySubmissionItemSchema = z.object({
  id: z.string(),
  kind: mySubmissionKindSchema,
  entity_type: z.enum([
    'word',
    'pronunciation',
    'word_image',
    'word_audio',
    'example',
    'meaning',
    'word_suggestion',
  ]),
  lemma: z.string().nullable(),
  status: contributionStatusSchema,
  created_at: z.string(),
  review_comment: z.string().nullable(),
  word_id: z.string().nullable(),
  action: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  reason_code: z.string().nullable().optional(),
  reviewed_at: z.string().nullable().optional(),
});

export const listMyContributionsResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(mySubmissionItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const myContributionDetailParamsSchema = z.object({
  kind: mySubmissionKindSchema,
  id: opaqueId,
});

export const myContributionDetailResponseSchema = z.object({
  success: z.literal(true),
  data: mySubmissionItemSchema,
});

export const skipContributionResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    skipped: z.boolean(),
  }),
});
