import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';
import {
  TUTUR_ADAT_REPORT_REASONS,
  TUTUR_ADAT_REPORT_TARGETS,
} from '@/shared/database/drizzle/schema/tutur-adat.schema';
import { normalizeTag } from '@/modules/tutur-adat/application/utils/tutur-adat.utils';

/** Kategori = slug katalog `tutur_adat_categories` (bukan ULID). */
const categoryIdSchema = z
  .string({ error: 'Kategori wajib dipilih' })
  .trim()
  .min(1, 'Kategori wajib dipilih')
  .max(64, 'Kategori tidak valid')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Kategori tidak valid');

const tagSchema = z.preprocess(
  (value) =>
    typeof value === 'string' ? (normalizeTag(value) ?? '') : value,
  z
    .string({ error: 'Tag tidak valid' })
    .min(1, 'Tag tidak valid')
    .max(40, 'Tag maksimal 40 karakter')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Tag hanya huruf kecil, angka, hyphen'),
);

const tagsSchema = z
  .array(tagSchema)
  .max(8, 'Tag maksimal 8 per entri')
  .default([])
  .transform((tags) => [...new Set(tags)]);

const BODY_MD_MAX = 20_000;

const entryPayloadFields = {
  title: z
    .string({ error: 'Judul wajib diisi' })
    .trim()
    .min(2, 'Judul minimal 2 karakter')
    .max(200, 'Judul maksimal 200 karakter'),
  body_md: z
    .string({ error: 'Isi wajib diisi' })
    .trim()
    .min(1, 'Isi wajib diisi')
    .max(BODY_MD_MAX, 'Isi terlalu panjang (maks 20.000 karakter)'),
  category_id: categoryIdSchema,
  tags: tagsSchema,
};

export const submitContributionBodySchema = z.object({
  kind: z.enum(['new', 'edit'], { error: 'Jenis usulan tidak valid' }),
  entry_id: z
    .string()
    .trim()
    .min(1, 'Entri wajib dipilih')
    .max(120, 'Entri tidak valid')
    .nullable()
    .optional(),
  ...entryPayloadFields,
});

export type SubmitContributionBody = z.infer<typeof submitContributionBodySchema>;

export const resubmitContributionBodySchema = z.object({
  ...entryPayloadFields,
});

export const adminCreateEntryBodySchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug hanya huruf kecil, angka, hyphen')
    .optional(),
  ...entryPayloadFields,
  status: z.enum(['draft', 'published']).default('draft'),
});

export const adminUpdateEntryBodySchema = z.object({
  ...entryPayloadFields,
  status: z.enum(['draft', 'published', 'archived']).optional(),
  change_note: z.string().trim().max(300).nullable().optional(),
});

export const listEntriesQuerySchema = z.object({
  category_id: categoryIdSchema.optional(),
  tag: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      const list = Array.isArray(value) ? value : value.split(',');
      const slugs = [
        ...new Set(
          list
            .map((t) => normalizeTag(t))
            .filter((t): t is string => Boolean(t)),
        ),
      ];
      return slugs.length > 0 ? slugs : undefined;
    }),
  q: z.string().trim().max(100, 'Kata kunci maksimal 100 karakter').optional(),
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;

export const searchEntriesQuerySchema = z.object({
  q: z
    .string({ error: 'Kata kunci pencarian wajib diisi' })
    .trim()
    .min(1, 'Kata kunci pencarian wajib diisi')
    .max(100, 'Kata kunci maksimal 100 karakter'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type SearchEntriesQuery = z.infer<typeof searchEntriesQuerySchema>;

export const listTagsQuerySchema = z.object({
  q: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const listAdminEntriesQuerySchema = z.object({
  status: z.enum(['draft', 'published', 'archived']).optional(),
  category_id: categoryIdSchema.optional(),
  q: z.string().trim().max(100).optional(),
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listAdminContributionsQuerySchema = z.object({
  status: z
    .enum(['pending', 'needs_revision', 'approved', 'rejected'])
    .optional(),
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reviewContributionBodySchema = z.object({
  decision: z.enum(['approve', 'needs_revision', 'reject']),
  revision_note: z.string().trim().max(1000).nullable().optional(),
  reject_reason_code: z.string().trim().max(64).nullable().optional(),
  reject_reason_text: z.string().trim().max(1000).nullable().optional(),
});

export const entryCommentsQuerySchema = z.object({
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createCommentBodySchema = z.object({
  body: z
    .string({ error: 'Isi komentar wajib diisi' })
    .trim()
    .min(1, 'Isi komentar wajib diisi')
    .max(2000, 'Komentar maksimal 2000 karakter'),
  parent_id: opaqueId.nullable().optional(),
  image_url: z.string().url().startsWith('https://').nullable().optional(),
});

export const updateCommentBodySchema = z.object({
  body: z
    .string({ error: 'Isi komentar wajib diisi' })
    .trim()
    .min(1, 'Isi komentar wajib diisi')
    .max(2000, 'Komentar maksimal 2000 karakter'),
});

export const submitReportBodySchema = z.object({
  target_type: z.enum(TUTUR_ADAT_REPORT_TARGETS),
  target_id: opaqueId,
  reason_code: z.enum(TUTUR_ADAT_REPORT_REASONS),
  note: z.string().trim().max(500).nullable().optional(),
});

export const listReportsQuerySchema = z.object({
  status: z.enum(['open', 'resolved', 'dismissed']).optional(),
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const resolveReportBodySchema = z.object({
  resolution: z.enum(['dismissed', 'taken_down']),
  resolution_note: z.string().trim().max(1000).nullable().optional(),
});

export const entryIdParamSchema = z.object({ id: opaqueId });
export const entrySlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(120),
});
export const commentIdParamSchema = z.object({ id: opaqueId });
export const contributionIdParamSchema = z.object({ id: opaqueId });
export const reportIdParamSchema = z.object({ id: opaqueId });
export const revisionIdParamSchema = z.object({
  id: opaqueId,
  revisionId: opaqueId,
});

export const setEntryClapsBodySchema = z.object({
  count: z.coerce.number().int().min(0).max(50),
});
