import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';
import {
  CONTENT_REPORT_REASONS,
  CONTENT_REPORT_RESOLUTIONS,
  CONTENT_REPORT_STATUSES,
  CONTENT_REPORT_TARGETS,
} from '@/shared/database/drizzle/schema/content-reports.schema';

export const submitContentReportBodySchema = z.object({
  target_type: z.enum(CONTENT_REPORT_TARGETS),
  target_id: opaqueId,
  reason_code: z.enum(CONTENT_REPORT_REASONS),
  note: z
    .string()
    .trim()
    .max(500, 'Catatan maksimal 500 karakter')
    .optional()
    .nullable(),
});

export type SubmitContentReportBody = z.infer<typeof submitContentReportBodySchema>;

export const createContentReportResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    target_type: z.enum(CONTENT_REPORT_TARGETS),
    target_id: z.string(),
    reason_code: z.enum(CONTENT_REPORT_REASONS),
    status: z.literal('open'),
    created_at: z.string(),
  }),
});

export const listContentReportsQuerySchema = z.object({
  status: z.enum(CONTENT_REPORT_STATUSES).default('open'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: opaqueId.optional(),
});

export type ListContentReportsQuery = z.infer<typeof listContentReportsQuerySchema>;

export const resolveContentReportBodySchema = z.object({
  resolution: z.enum(CONTENT_REPORT_RESOLUTIONS, {
    error: 'Tindakan tidak dikenali',
  }),
  note: z
    .string()
    .trim()
    .min(3, 'Tindakan wajib diisi minimal 3 karakter')
    .max(500, 'Tindakan maksimal 500 karakter')
    .optional(),
});

export type ResolveContentReportBody = z.infer<typeof resolveContentReportBodySchema>;

export const contentReportIdParamSchema = z.object({ id: opaqueId });

const snapshotSchema = z
  .object({
    owner_id: z.string(),
    body: z.string().nullable(),
    image_urls: z.array(z.string()).nullable(),
    status: z.string().nullable(),
    username: z.string().nullable(),
    display_name: z.string().nullable(),
  })
  .nullable();

export const contentReportItemSchema = z.object({
  id: z.string(),
  target_type: z.enum(CONTENT_REPORT_TARGETS),
  target_id: z.string(),
  target_snapshot: snapshotSchema,
  target_missing: z.boolean(),
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  reason_code: z.enum(CONTENT_REPORT_REASONS),
  note: z.string().nullable(),
  status: z.enum(CONTENT_REPORT_STATUSES),
  resolution: z.enum(CONTENT_REPORT_RESOLUTIONS).nullable(),
  resolution_note: z.string().nullable(),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
});

export const contentReportItemResponseSchema = z.object({
  success: z.literal(true),
  data: contentReportItemSchema,
});

export const contentReportListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(contentReportItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});
