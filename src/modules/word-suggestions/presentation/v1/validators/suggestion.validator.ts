import { z } from 'zod';
import {
  usageLabelSchema,
  wordTypeSchema,
} from '@/modules/word/presentation/v1/validators/create-word.validator';
import { USAGE_LABELS } from '@/shared/constants/usage-labels';
import { choiceId, opaqueId } from '@/shared/validation/id';
import {
  STOCK_WORD_IMAGE_PROVIDERS,
  isAllowedStockImageUrl,
  isStockWordImageProvider,
} from '@/modules/word/domain/word-image-provider';
import { wordImageAttributionSchema } from '@/modules/word/presentation/v1/validators/word-image-input';
import type {
  ProposedChanges,
  SuggestionReasonCode,
} from '../../../domain/entities/word-suggestion.entity';
import {
  SUGGESTION_REASON_CODES,
  composeReasonDisplay,
} from '../../../domain/entities/word-suggestion.entity';

const ulid = opaqueId;
const wordClassId = choiceId('Kelas kata');

const meaningChangeSchema = z.object({
  meaning_id: ulid.optional(),
  action: z.enum(['update', 'add', 'delete']),
  word_class_id: wordClassId.optional(),
  definition: z.string().max(5000).optional(),
  translations: z
    .array(
      z.object({
        language_id: ulid,
        translation_text: z.string().trim().min(1).max(500),
        translation_type: z.string().max(50).optional(),
      }),
    )
    .optional(),
  // Tambah contoh baru tetap lewat POST /meanings/:id/examples, bukan nested di meanings.
  examples: z
    .array(z.unknown())
    .max(0, 'Contoh kalimat ditambahkan lewat menu Tambah contoh, bukan usulan perubahan')
    .optional(),
});

/** #244: ubah atau hapus contoh published - top-level proposed_changes.examples. */
const exampleChangeSchema = z
  .object({
    example_id: ulid,
    action: z.enum(['update', 'delete']),
    source_sentence: z.string().trim().min(1).max(2000).optional(),
    target_sentence: z.string().trim().max(2000).nullish(),
  })
  .superRefine((ex, ctx) => {
    if (ex.action === 'update' && ex.source_sentence === undefined && ex.target_sentence === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['source_sentence'],
        message: 'Isi kalimat contoh atau artinya yang baru',
      });
    }
  });

/** Ubah notasi pelafalan published - top-level proposed_changes.pronunciations. */
const pronunciationChangeSchema = z.object({
  pronunciation_id: ulid,
  action: z.literal('update'),
  // Raw tanpa slash tepi; client normalisasi sebelum kirim.
  value: z
    .string()
    .trim()
    .min(1, 'Isi pelafalan yang baru')
    .max(255)
    .transform((v) => v.replace(/^\/+|\/+$/g, '').trim())
    .refine((v) => v.length > 0, 'Isi pelafalan yang baru'),
});

const relationChangeSchema = z
  .object({
    action: z.enum(['add', 'remove']),
    relation_type: z.enum([
      'synonym',
      'antonym',
      'has_component',
      'derived_from',
      'variant_of',
      'nonstandard_of',
    ]),
    word_id: ulid.optional(),
    // PRD relasi-lemma: lemma target; belum ada di kamus = dibuat saat approve.
    lemma: z.string().trim().min(1, 'Lemma tidak boleh kosong').max(255).optional(),
  })
  .superRefine((rel, ctx) => {
    const hasId = rel.word_id !== undefined;
    const hasLemma = rel.lemma !== undefined;
    if (rel.action === 'remove') {
      if (!hasId) {
        ctx.addIssue({ code: 'custom', path: ['word_id'], message: 'action=remove wajib word_id' });
      }
      return;
    }
    if (hasId && hasLemma) {
      ctx.addIssue({
        code: 'custom',
        path: ['lemma'],
        message: 'Pilih salah satu: word_id (kata yang sudah ada) atau lemma',
      });
    }
    if (!hasId && !hasLemma) {
      ctx.addIssue({
        code: 'custom',
        path: ['lemma'],
        message: 'Wajib mengisi word_id atau lemma',
      });
    }
  });

// PRD relasi-lemma: usul gabung/keluar kelompok makna, atau usul kelompok baru.
const groupChangeSchema = z
  .object({
    action: z.enum(['add', 'remove']),
    group_id: ulid.optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullish(),
    word_ids: z.array(ulid).max(10).optional(),
    // Anggota yang belum ada di kamus - dibuat saat approve.
    lemmas: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
  })
  .superRefine((g, ctx) => {
    if (g.action === 'remove') {
      if (!g.group_id) {
        ctx.addIssue({ code: 'custom', path: ['group_id'], message: 'action=remove wajib group_id' });
      }
      return;
    }
    if (g.group_id) return;
    if (!g.name) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'Isi group_id untuk kelompok yang sudah ada, atau name untuk kelompok baru',
      });
    }
  });

const variantChangeSchema = z.object({
  action: z.enum(['add', 'remove']),
  form: z.string().trim().min(1).max(255),
  variant_type: z.enum(['alternative', 'inflection', 'derivation', 'reduplication']).default('alternative'),
  dialect_id: ulid.nullable().optional(),
});

const imageChangeSchema = z
  .object({
    action: z.enum(['add', 'remove', 'set_primary']),
    image_id: ulid.optional(),
    url: z.string().url().optional(),
    provider: z.enum([...STOCK_WORD_IMAGE_PROVIDERS, 'github', 'imagekit']).optional(),
    provider_file_id: z.string().trim().min(1).max(255).optional(),
    alt_text: z.string().trim().max(500).nullish(),
    is_primary: z.boolean().optional(),
    /** Kredit Media Explorer; hanya dipakai action=add stock. */
    attribution: wordImageAttributionSchema.optional(),
  })
  .superRefine((img, ctx) => {
    if (img.action === 'add') {
      if (!img.url) ctx.addIssue({ code: 'custom', path: ['url'], message: 'action=add wajib url' });
      if (!img.provider_file_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['provider_file_id'],
          message: 'action=add wajib provider_file_id',
        });
      }
      if (
        img.provider &&
        isStockWordImageProvider(img.provider) &&
        img.url &&
        !isAllowedStockImageUrl(img.provider, img.url)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['url'],
          message: 'URL gambar tidak cocok dengan penyedia yang dipilih',
        });
      }
    }
    if ((img.action === 'remove' || img.action === 'set_primary') && !img.image_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['image_id'],
        message: `action=${img.action} wajib image_id`,
      });
    }
  });

const proposedChangesObjectSchema = z
  .object({
    word_type: wordTypeSchema.optional(),
    lemma: z.string().trim().min(1).max(255).optional(),
    notes: z.string().max(2000).optional(),
    meanings: z.array(meaningChangeSchema).max(10).optional(),
    examples: z.array(exampleChangeSchema).max(10).optional(),
    pronunciations: z.array(pronunciationChangeSchema).max(10).optional(),
    category_ids_to_add: z.array(ulid).optional(),
    category_ids_to_remove: z.array(ulid).optional(),
    usage_labels_to_add: z.array(usageLabelSchema).max(USAGE_LABELS.length).optional(),
    usage_labels_to_remove: z.array(usageLabelSchema).max(USAGE_LABELS.length).optional(),
    relations: z.array(relationChangeSchema).max(10).optional(),
    variants: z.array(variantChangeSchema).max(10).optional(),
    images: z.array(imageChangeSchema).max(5).optional(),
    groups: z.array(groupChangeSchema).max(5).optional(),
  })
  .refine(
    (p) =>
      p.word_type !== undefined ||
      p.lemma !== undefined ||
      p.notes !== undefined ||
      (p.meanings?.length ?? 0) > 0 ||
      (p.examples?.length ?? 0) > 0 ||
      (p.pronunciations?.length ?? 0) > 0 ||
      (p.category_ids_to_add?.length ?? 0) > 0 ||
      (p.category_ids_to_remove?.length ?? 0) > 0 ||
      (p.usage_labels_to_add?.length ?? 0) > 0 ||
      (p.usage_labels_to_remove?.length ?? 0) > 0 ||
      (p.relations?.length ?? 0) > 0 ||
      (p.variants?.length ?? 0) > 0 ||
      (p.images?.length ?? 0) > 0 ||
      (p.groups?.length ?? 0) > 0,
    { message: 'Minimal satu field perubahan harus diisi' },
  )
  .superRefine((p, ctx) => {
    const primaryAdds = (p.images ?? []).filter((i) => i.action === 'add' && i.is_primary).length;
    if (primaryAdds > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['images'],
        message: 'Maksimal satu gambar is_primary=true di batch add',
      });
    }
  });

export const suggestionReasonCodeSchema = z.enum(SUGGESTION_REASON_CODES);

export const createSuggestionSchema = z
  .object({
    proposed_changes: proposedChangesObjectSchema,
    reason_code: suggestionReasonCodeSchema.optional(),
    reason_text: z.string().trim().max(500).optional(),
    // deprecated back-compat
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .superRefine((body, ctx) => {
    const code = body.reason_code ?? (body.reason ? 'other' : undefined);
    if (!code) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason_code'],
        message: 'reason_code wajib diisi',
      });
      return;
    }
    const text = body.reason_text ?? (code === 'other' && body.reason ? body.reason : undefined);
    if (code === 'other') {
      if (!text || text.trim().length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['reason_text'],
          message: 'reason_text wajib (min 3) jika reason_code=other',
        });
      }
    }
  });

export type CreateSuggestionRequest = z.infer<typeof createSuggestionSchema>;

export function resolveReasonFields(body: CreateSuggestionRequest): {
  reasonCode: SuggestionReasonCode;
  reasonDisplay: string;
  reasonText: string | null;
} {
  const reasonCode = (body.reason_code ?? 'other') as SuggestionReasonCode;
  const reasonText =
    body.reason_text?.trim() ||
    (reasonCode === 'other' && body.reason ? body.reason.trim() : null) ||
    null;
  return {
    reasonCode,
    reasonText,
    reasonDisplay: composeReasonDisplay(reasonCode, reasonText),
  };
}

/** Map body snake_case → ProposedChanges camelCase (domain). */
export function mapProposedChanges(
  raw: CreateSuggestionRequest['proposed_changes'],
): ProposedChanges {
  return {
    wordType: raw.word_type,
    lemma: raw.lemma,
    notes: raw.notes,
    meanings: raw.meanings?.map((m) => ({
      meaningId: m.meaning_id,
      action: m.action,
      wordClassId: m.word_class_id,
      // #491: add makna tanpa definisi = placeholder "-" (bukan error).
      definition: m.action === 'add' ? m.definition?.trim() || '-' : m.definition,
      translations: m.translations?.map((t) => ({
        languageId: t.language_id,
        translationText: t.translation_text,
        translationType: t.translation_type,
      })),
    })),
    examples: raw.examples?.map((ex) => ({
      exampleId: ex.example_id,
      action: ex.action,
      sourceSentence: ex.source_sentence,
      targetSentence: ex.target_sentence === undefined ? undefined : ex.target_sentence,
    })),
    pronunciations: raw.pronunciations?.map((p) => ({
      pronunciationId: p.pronunciation_id,
      action: p.action,
      value: p.value,
    })),
    categoryIdsToAdd: raw.category_ids_to_add,
    categoryIdsToRemove: raw.category_ids_to_remove,
    usageLabelsToAdd: raw.usage_labels_to_add,
    usageLabelsToRemove: raw.usage_labels_to_remove,
    relations: raw.relations?.map((r) => ({
      action: r.action,
      relationType: r.relation_type,
      wordId: r.word_id,
      lemma: r.lemma,
    })),
      variants: raw.variants?.map((v) => ({
        action: v.action,
        form: v.form,
        variantType: v.variant_type,
        dialectId: v.dialect_id ?? null,
      })),
      groups: raw.groups?.map((g) => ({
        action: g.action,
        groupId: g.group_id,
        name: g.name,
        description: g.description ?? null,
        wordIds: g.word_ids ?? [],
        lemmas: g.lemmas ?? [],
      })),
    images: raw.images?.map((i) => ({
      action: i.action,
      imageId: i.image_id,
      url: i.url,
      provider: i.provider,
      providerFileId: i.provider_file_id,
      altText: i.alt_text ?? undefined,
      isPrimary: i.is_primary,
      attribution: i.attribution,
    })),
  };
}

export const createSuggestionResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    suggestion_id: z.string().length(26),
    word_id: z.string().length(26),
    word_lemma: z.string(),
    status: z.enum(['pending', 'approved']),
    created_at: z.string(),
    message: z.string(),
  }),
});

export const suggestionListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(
    z.object({
      id: z.string().length(26),
      word_id: z.string().length(26),
      word_lemma: z.string(),
      contributor_id: z.string().length(26),
      contributor_username: z.string().nullable(),
      contributor_display_name: z.string().nullable(),
      reason: z.string(),
      reason_code: suggestionReasonCodeSchema,
      status: z.enum(['pending', 'approved', 'rejected', 'corrected']),
      created_at: z.string(),
      summary_changes: z.object({
        lemma: z.string().nullable(),
        notes: z.string().nullable(),
        word_type: z.string().nullable(),
        meanings_count: z.number(),
        examples_count: z.number(),
        pronunciations_count: z.number(),
    categories_added: z.number(),
    categories_removed: z.number(),
    usage_labels_added: z.number(),
    usage_labels_removed: z.number(),
    relations_count: z.number(),
    variants_count: z.number(),
    images_count: z.number(),
    groups_count: z.number(),
  }),
    }),
  ),
  meta: z.object({
    limit: z.number(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const suggestionDetailResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    suggestion: z.object({
      id: z.string().length(26),
      word_id: z.string().length(26),
      word_lemma: z.string(),
      contributor_id: z.string().length(26),
      contributor_username: z.string().nullable(),
      contributor_display_name: z.string().nullable(),
      reason: z.string(),
      reason_code: suggestionReasonCodeSchema,
      proposed_changes: z.any(),
      status: z.enum(['pending', 'approved', 'rejected', 'corrected']),
      created_at: z.string(),
    }),
    current_word: z.object({
      lemma: z.string(),
      notes: z.string().nullable(),
      word_type: z.string(),
      meanings: z.array(
        z.object({
          id: z.string().length(26),
          word_class: z.object({ code: z.string(), name: z.string() }).nullable(),
          definition: z.string(),
          translations: z.array(z.object({ translation_text: z.string() })),
        }),
      ),
      examples: z.array(
        z.object({
          id: z.string().length(26),
          meaning_id: z.string().length(26),
          source_sentence: z.string(),
          target_sentence: z.string().nullable(),
        }),
      ),
      pronunciations: z.array(
        z.object({
          id: z.string().length(26),
          notation: z.string(),
          value: z.string(),
          dialect_id: z.string().nullable(),
        }),
      ),
      category_ids: z.array(z.string().length(26)),
      usage_labels: z.array(usageLabelSchema),
      relations: z.array(
        z.object({
          relation_type: z.string(),
          word_id: z.string().length(26),
          lemma: z.string(),
        }),
      ),
      variants: z.array(
        z.object({
          form: z.string(),
          variant_type: z.string(),
          dialect_id: z.string().nullable(),
        }),
      ),
      groups: z.array(
        z.object({
          group_id: z.string().length(26),
          name: z.string(),
          member_word_ids: z.array(z.string().length(26)),
        }),
      ),
      images: z.array(
        z.object({
          id: z.string().length(26),
          url: z.string(),
          is_primary: z.boolean(),
          alt_text: z.string().nullable(),
        }),
      ),
    }),
    diff: z.object({
      lemma: z.object({
        current: z.string().nullable(),
        proposed: z.string().nullable(),
        changed: z.boolean(),
      }),
      notes: z.object({
        current: z.string().nullable(),
        proposed: z.string().nullable(),
        changed: z.boolean(),
      }),
      word_type: z.object({
        current: z.string().nullable(),
        proposed: z.string().nullable(),
        changed: z.boolean(),
      }),
      meanings: z.array(
        z.object({
          meaning_id: z.string().length(26).nullable(),
          changes: z.array(
            z.object({
              label: z.string().optional(),
              current: z.string().nullable(),
              proposed: z.string().nullable(),
              changed: z.boolean(),
            }),
          ),
        }),
      ),
      examples: z.array(
        z.object({
          example_id: z.string().length(26),
          changes: z.array(
            z.object({
              label: z.string().optional(),
              current: z.string().nullable(),
              proposed: z.string().nullable(),
              changed: z.boolean(),
            }),
          ),
        }),
      ),
      pronunciations: z.array(
        z.object({
          pronunciation_id: z.string().length(26),
          changes: z.array(
            z.object({
              label: z.string().optional(),
              current: z.string().nullable(),
              proposed: z.string().nullable(),
              changed: z.boolean(),
            }),
          ),
        }),
      ),
      categories: z.object({
        added: z.array(z.string().length(26)),
        removed: z.array(z.string().length(26)),
      }),
      usage_labels: z.object({
        added: z.array(usageLabelSchema),
        removed: z.array(usageLabelSchema),
      }),
      relations: z.object({
        added: z.array(
          z.object({
            relation_type: z.string(),
            word_id: z.string().length(26).optional(),
            lemma: z.string().optional(),
            new_word: z.boolean().optional(),
          }),
        ),
        removed: z.array(
          z.object({
            relation_type: z.string(),
            word_id: z.string().length(26),
            lemma: z.string().optional(),
          }),
        ),
      }),
    variants: z.object({
      added: z.array(z.object({ form: z.string(), variant_type: z.string() })),
      removed: z.array(z.object({ form: z.string(), variant_type: z.string() })),
    }),
    groups: z.object({
      joined: z.array(z.object({ group_id: z.string().length(26), name: z.string() })),
      left: z.array(z.object({ group_id: z.string().length(26), name: z.string() })),
      created: z.array(
        z.object({
          name: z.string(),
          member_lemmas: z.array(z.string()),
          new_word_lemmas: z.array(z.string()).optional(),
        }),
      ),
    }),
      images: z.object({
        added: z.array(
          z.object({
            url: z.string(),
            is_primary: z.boolean(),
            provider: z.string().nullable().optional(),
            provider_file_id: z.string().nullable().optional(),
          }),
        ),
        removed: z.array(z.object({ image_id: z.string().length(26) })),
        set_primary: z.array(z.object({ image_id: z.string().length(26) })),
      }),
    }),
  }),
});

export const approveResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    suggestion_id: z.string().length(26),
    word_id: z.string().length(26),
    word_lemma: z.string(),
    status: z.literal('approved'),
    changes_applied: z.number(),
    skipped_duplicates: z
      .array(
        z.object({
          meaning_id: z.string(),
          definition: z.string(),
          translation_text: z.string(),
        }),
      )
      .optional(),
    message: z.string(),
  }),
});

export const rejectResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    suggestion_id: z.string().length(26),
    status: z.literal('rejected'),
  }),
});

export const changeHistoryResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(
    z.object({
      id: z.string().length(26),
      timestamp: z.string(),
      actor: z.object({
        user_id: z.string(),
        username: z.string().nullable(),
        display_name: z.string().nullable(),
      }),
      type: z.enum(['direct_edit', 'suggest_edit', 'duplicate_vote']),
      entity: z.string(),
      action: z.string(),
      action_label: z.string(),
      changes: z.array(
        z.object({
          entity: z.string(),
          field: z.string(),
          context: z.string().nullable().optional(),
          change_kind: z.enum(['added', 'removed', 'updated', 'media_updated']).optional(),
          old_value: z.any().nullable(),
          new_value: z.any().nullable(),
          display_old: z.string(),
          display_new: z.string(),
        }),
      ),
      source: z
        .object({
          suggestion_id: z.string().length(26),
          suggested_by: z.object({
            user_id: z.string().length(26),
            username: z.string().nullable(),
            display_name: z.string().nullable(),
          }),
          reason: z.string(),
          reviewer: z
            .object({
              user_id: z.string().length(26),
              username: z.string().nullable(),
              display_name: z.string().nullable(),
            })
            .nullable(),
          review_comment: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
  meta: z.object({
    limit: z.number(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const adminListSuggestionsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'corrected']).optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  cursor: z.string().length(26).optional(),
});

export const approveSuggestionBodySchema = z.object({
  comment: z.string().max(500).optional(),
  /** Keputusan foto ImageKit yang ditambahkan di usulan (opsional). */
  image_decisions: z
    .array(
      z.object({
        /** Indeks di proposed_changes.images (hanya action=add), atau provider_file_id */
        key: z.string().trim().min(1).max(255),
        decision: z.enum(['approve', 'reject']),
      }),
    )
    .max(10)
    .optional(),
});

export const rejectSuggestionBodySchema = z.object({
  comment: z.string().trim().min(1).max(500),
});
