import { z } from 'zod';
import { PANTUN_REACTION_KINDS } from '@/shared/database/drizzle/schema/pantun-reactions.schema';
import { opaqueId } from '@/shared/validation/id';

const lineSchema = z
  .string({ error: 'Baris pantun wajib diisi' })
  .trim()
  .min(1, 'Baris pantun wajib diisi')
  .max(120, 'Satu baris maksimal 120 karakter');

export const pantunLinesSchema = z
  .array(lineSchema, { error: 'Pantun harus terdiri dari 4 baris' })
  .length(4, 'Pantun harus terdiri dari 4 baris');

export const rhymeSchemeSchema = z.enum(['ABAB', 'AAAA'], {
  error: 'Pola rima tidak valid. Pakai ABAB atau AAAA.',
});

export const createPantunBodySchema = z.object({
  lines: pantunLinesSchema,
  /** Opsional: server deteksi sendiri ABAB/AAAA dari baris. */
  rhyme_scheme: rhymeSchemeSchema.optional(),
  /** Tema (row categories); opsional. */
  category_id: opaqueId.nullish(),
  /** Kode bahasa; default 'id'. */
  language: z
    .string({ error: 'Bahasa tidak valid' })
    .trim()
    .min(2, 'Bahasa tidak valid')
    .max(8, 'Bahasa tidak valid')
    .optional(),
});

export type CreatePantunBody = z.infer<typeof createPantunBodySchema>;

export const createPantunReplyBodySchema = z.object({
  lines: pantunLinesSchema,
  /** Opsional: server deteksi sendiri ABAB/AAAA dari baris. */
  rhyme_scheme: rhymeSchemeSchema.optional(),
  category_id: opaqueId.nullish(),
  language: z
    .string({ error: 'Bahasa tidak valid' })
    .trim()
    .min(2, 'Bahasa tidak valid')
    .max(8, 'Bahasa tidak valid')
    .optional(),
});

export type CreatePantunReplyBody = z.infer<typeof createPantunReplyBodySchema>;

export const updatePantunReplyBodySchema = createPantunReplyBodySchema;

export type UpdatePantunReplyBody = z.infer<typeof updatePantunReplyBodySchema>;

export const pantunIdParamSchema = z.object({
  id: opaqueId,
});

export const pantunReplyIdParamSchema = z.object({
  id: opaqueId,
});

export const listPantunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: opaqueId.optional(),
  category_id: opaqueId.optional(),
});

export type ListPantunsQuery = z.infer<typeof listPantunsQuerySchema>;

export const pantunSearchQuerySchema = z.object({
  q: z
    .string({ error: 'Kata kunci pencarian wajib diisi' })
    .trim()
    .min(1, 'Kata kunci pencarian wajib diisi')
    .max(100, 'Kata kunci pencarian maksimal 100 karakter'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type PantunSearchQuery = z.infer<typeof pantunSearchQuerySchema>;

export const listAdminPantunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: opaqueId.optional(),
});

export type ListAdminPantunsQuery = z.infer<typeof listAdminPantunsQuerySchema>;

export const pantunReactionKindSchema = z.enum(PANTUN_REACTION_KINDS);
export type PantunReactionKindBody = z.infer<typeof pantunReactionKindSchema>;

export const pantunReactionSummaryWireSchema = z.object({
  counts_by_kind: z.record(z.string(), z.number().int()),
  total: z.number().int(),
  my_kind: pantunReactionKindSchema.nullable(),
});

export const putPantunReactionBodySchema = z.object({
  kind: pantunReactionKindSchema,
});
export type PutPantunReactionBody = z.infer<typeof putPantunReactionBodySchema>;

export const listPantunReactorsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  kind: pantunReactionKindSchema.optional(),
});
export type ListPantunReactorsQuery = z.infer<
  typeof listPantunReactorsQuerySchema
>;

export const pantunReactionSummaryResponseSchema = z.object({
  success: z.literal(true),
  data: pantunReactionSummaryWireSchema,
});

export const pantunReactorListResponseSchema = z.object({
  data: z.array(
    z.object({
      user_id: z.string(),
      username: z.string().nullable(),
      display_name: z.string().nullable(),
      avatar_url: z.string().nullable(),
      kind: pantunReactionKindSchema,
      reacted_at: z.string(),
    }),
  ),
  meta: z.object({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const pantunReplyReactionParamSchema = z.object({
  id: opaqueId,
  replyId: opaqueId,
});

const pantunLineItemSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  is_verifier: z.boolean(),
  parent_id: z.string().nullable(),
  language: z.string(),
  theme_id: z.string().nullable(),
  /** Null bila voice-only (lines kosong). */
  rhyme_scheme: rhymeSchemeSchema.nullable(),
  /** 0 = voice-only; 4 = pantun teks (opsional bersama audio). */
  lines: z
    .array(z.string())
    .refine((v) => v.length === 0 || v.length === 4, {
      message: 'Pantun harus 4 baris atau kosong (voice-only)',
    }),
  audio_url: z.string().nullable(),
  audio_mime_type: z.string().nullable(),
  audio_duration_ms: z.number().nullable(),
  status: z.enum(['published', 'taken_down', 'deleted_by_author']),
  reaction_summary: pantunReactionSummaryWireSchema.optional(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
  is_edited: z.boolean(),
});

export const pantunItemSchema = pantunLineItemSchema;

export const createPantunResponseSchema = z.object({
  success: z.literal(true),
  data: pantunItemSchema,
});

export const listPantunsResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(pantunItemSchema),
  meta: z.object({
    limit: z.number(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const searchPantunsResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(pantunItemSchema),
  meta: z.object({
    limit: z.number(),
    q: z.string(),
  }),
});

export const pantunDetailResponseSchema = z.object({
  success: z.literal(true),
  data: pantunItemSchema.extend({
    replies: z.array(pantunLineItemSchema),
  }),
});

export const deletePantunResponseSchema = z.object({
  success: z.literal(true),
  data: z.null(),
});


const pantunReplyRevisionItemSchema = z.object({
  lines: z.array(z.string()).length(4),
  rhyme_scheme: rhymeSchemeSchema,
  editor_id: z.string(),
  created_at: z.string(),
});

export const pantunReplyEditHistoryResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    current: z.object({
      lines: z.array(z.string()).length(4),
      rhyme_scheme: rhymeSchemeSchema,
    }),
    revisions: z.array(pantunReplyRevisionItemSchema),
  }),
});
