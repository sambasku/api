import { z } from 'zod';
import {
  CONTENT_LINK_CAP,
  CONTENT_LINK_KINDS,
  contentLinkRefSchema,
} from '@/modules/content-link/presentation/content-link-ref.schema';
import { EXPLORE_MARKDOWN_MAX } from '@/shared/markdown/markdown.utils';
import {
  KARYA_BOOK_CREDIT_ROLES,
  KARYA_BOOK_TYPES,
  KARYA_FILM_CREDIT_ROLES,
  KARYA_FILM_TYPES,
  KARYA_KINDS,
  KARYA_MUSIC_CREDIT_ROLES,
  KARYA_MUSIC_RELEASE_TYPES,
} from '@/shared/database/drizzle/schema/karyas.schema';
import {
  KARYA_EXCERPT_FAIR_QUOTE_MAX_CHARS,
  KARYA_EXCERPT_FAIR_QUOTE_MAX_LINES,
  KARYA_EXCERPT_FULL_TEXT_RIGHTS,
  KARYA_EXCERPT_KINDS,
  KARYA_EXCERPT_RIGHTS_STATUSES,
} from '@/shared/database/drizzle/schema/karya-excerpts.schema';
import { KARYA_CONTRIBUTION_KINDS } from '@/shared/database/drizzle/schema/karya-contributions.schema';

export const KARYA_SAMBAS_CONNECTION_TYPES = [
  'creator_origin',
  'language',
  'location',
  'theme',
  'other',
] as const;

export const KARYA_ACCESS_LINK_KINDS = [
  'listen',
  'watch',
  'trailer',
  'buy',
  'read',
  'stream',
  'official',
  'other',
] as const;

const nonEmpty = z.string().trim().min(1);

export const KARYA_RELATED_KINDS = CONTENT_LINK_KINDS;

export const karyaRelatedRefSchema = contentLinkRefSchema;

export const sambasConnectionSchema = z
  .object({
    type: z.enum(KARYA_SAMBAS_CONNECTION_TYPES),
    note: nonEmpty.max(500),
  })
  .strict();

export const accessLinkSchema = z
  .object({
    kind: z.enum(KARYA_ACCESS_LINK_KINDS),
    label: nonEmpty.max(80),
    url: z.string().url().max(2000),
    is_primary: z.boolean().optional(),
  })
  .strict();

export const karyaCreditInputSchema = z
  .object({
    role: nonEmpty.max(40),
    name_text: nonEmpty.max(200),
    kreator_id: z.string().min(1).max(26).nullable().optional(),
    sort_order: z.number().int().min(0).max(999).optional(),
  })
  .strict();

function countLines(text: string): number {
  if (!text) return 0;
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').length;
}

/** True jika teks melebihi batas cuplikan fair_quote. */
export function exceedsFairQuoteLimit(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length > KARYA_EXCERPT_FAIR_QUOTE_MAX_CHARS) return true;
  return countLines(trimmed) > KARYA_EXCERPT_FAIR_QUOTE_MAX_LINES;
}

export function isFullTextRights(
  status: (typeof KARYA_EXCERPT_RIGHTS_STATUSES)[number],
): boolean {
  return (KARYA_EXCERPT_FULL_TEXT_RIGHTS as readonly string[]).includes(status);
}

/**
 * Gate hak excerpt (KARYA.md #8-#10).
 * - unknown → tidak boleh publish
 * - fair_quote → wajib dalam batas cuplikan
 * - teks di luar batas → wajib A2 + rights_note
 */
export function assertExcerptRights(input: {
  text: string;
  rightsStatus: (typeof KARYA_EXCERPT_RIGHTS_STATUSES)[number];
  rightsNote?: string | null;
}): { ok: true } | { ok: false; code: string; message: string } {
  const text = input.text.trim();
  if (!text) {
    return { ok: false, code: 'EXCERPT_EMPTY', message: 'Teks cuplikan wajib diisi' };
  }
  if (input.rightsStatus === 'unknown') {
    return {
      ok: false,
      code: 'EXCERPT_RIGHTS_UNKNOWN',
      message: 'Status hak unknown tidak boleh dipublish',
    };
  }
  const over = exceedsFairQuoteLimit(text);
  if (input.rightsStatus === 'fair_quote' && over) {
    return {
      ok: false,
      code: 'EXCERPT_FAIR_QUOTE_TOO_LONG',
      message: `Cuplikan fair_quote maks ${KARYA_EXCERPT_FAIR_QUOTE_MAX_LINES} baris atau ${KARYA_EXCERPT_FAIR_QUOTE_MAX_CHARS} karakter`,
    };
  }
  if (over && !isFullTextRights(input.rightsStatus)) {
    return {
      ok: false,
      code: 'EXCERPT_FULL_REQUIRES_A2',
      message:
        'Teks penuh hanya boleh dengan rights_status permission, licensed, atau public_domain',
    };
  }
  if (isFullTextRights(input.rightsStatus) && !input.rightsNote?.trim()) {
    return {
      ok: false,
      code: 'EXCERPT_RIGHTS_NOTE_REQUIRED',
      message: 'rights_note wajib diisi untuk teks berizin/lisensi/domain publik',
    };
  }
  return { ok: true };
}

function creditsHaveRequiredRole(
  kind: (typeof KARYA_KINDS)[number],
  credits: { role: string }[],
): boolean {
  if (kind === 'music') {
    return credits.some((c) => c.role === 'vocal');
  }
  // Film / buku: cukup ≥1 kredit (default buku: author).
  return credits.length > 0;
}

function creditRoleAllowed(
  kind: (typeof KARYA_KINDS)[number],
  role: string,
): boolean {
  if (kind === 'music') {
    return (KARYA_MUSIC_CREDIT_ROLES as readonly string[]).includes(role);
  }
  if (kind === 'book') {
    return (KARYA_BOOK_CREDIT_ROLES as readonly string[]).includes(role);
  }
  return (KARYA_FILM_CREDIT_ROLES as readonly string[]).includes(role);
}

function refineKaryaCredits(
  data: { kind: (typeof KARYA_KINDS)[number]; credits: { role: string }[] },
  ctx: z.RefinementCtx,
): void {
  if (!creditsHaveRequiredRole(data.kind, data.credits)) {
    const message =
      data.kind === 'music'
        ? 'Musik wajib punya minimal satu credit role vocal'
        : data.kind === 'book'
          ? 'Buku wajib punya minimal satu kredit'
          : 'Film wajib punya minimal satu kredit';
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['credits'],
      message,
    });
  }
  for (let i = 0; i < data.credits.length; i++) {
    if (!creditRoleAllowed(data.kind, data.credits[i]!.role)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['credits', i, 'role'],
        message: `Role tidak valid untuk kind ${data.kind}`,
      });
    }
  }
}

/** Trailer hanya untuk film - musik menolak kind access `trailer`. */
function refineTrailerFilmOnly(
  data: {
    kind: (typeof KARYA_KINDS)[number];
    access_links?: { kind: string }[];
  },
  ctx: z.RefinementCtx,
): void {
  if (data.kind === 'film') return;
  const links = data.access_links ?? [];
  for (let i = 0; i < links.length; i++) {
    if (links[i]?.kind === 'trailer') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['access_links', i, 'kind'],
        message: 'Trailer hanya untuk karya film',
      });
    }
  }
}

/** Album hanya untuk karya musik. */
function refineAlbumMusicOnly(
  data: { kind: (typeof KARYA_KINDS)[number]; music_album_title?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (data.kind === 'music' || !data.music_album_title?.trim()) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ['music_album_title'],
    message: 'Album hanya untuk karya musik',
  });
}

function refineKaryaPayload(
  data: {
    kind: (typeof KARYA_KINDS)[number];
    credits: { role: string }[];
    access_links?: { kind: string }[];
    music_album_title?: string | null;
  },
  ctx: z.RefinementCtx,
): void {
  refineKaryaCredits(data, ctx);
  refineTrailerFilmOnly(data, ctx);
  refineAlbumMusicOnly(data, ctx);
}

/** Field bersama; year + sambas opsional di usulan, edit, admin, dan publish. */
const karyaPayloadShared = {
  title: nonEmpty.max(300),
  kind: z.enum(KARYA_KINDS),
  year: z.number().int().min(1800).max(2100).optional().nullable(),
  sambas_connections: z
    .array(sambasConnectionSchema)
    .max(10)
    .optional()
    .default([]),
  language: z.string().trim().min(2).max(16).optional().nullable(),
  description: z.string().trim().max(EXPLORE_MARKDOWN_MAX).optional().nullable(),
  cover_url: z.string().url().max(2000).optional().nullable(),
  access_links: z.array(accessLinkSchema).max(20).optional().default([]),
  credits: z.array(karyaCreditInputSchema).min(1).max(50),
  music_release_type: z.enum(KARYA_MUSIC_RELEASE_TYPES).optional().nullable(),
  music_album_title: z.string().trim().max(200).optional().nullable(),
  music_duration_ms: z.number().int().min(0).max(86_400_000).optional().nullable(),
  music_is_cover: z.boolean().optional(),
  film_type: z.enum(KARYA_FILM_TYPES).optional().nullable(),
  film_runtime_min: z.number().int().min(1).max(1000).optional().nullable(),
  book_type: z.enum(KARYA_BOOK_TYPES).optional().nullable(),
};

/** Usulan contrib: omit `related` = no-op (jangan default ke []). */
const relatedOptionalNoDefault = z
  .array(karyaRelatedRefSchema)
  .max(CONTENT_LINK_CAP)
  .optional();

/** Admin create/update: body tanpa key boleh dianggap tanpa tautan. */
const relatedOptionalDefaultEmpty = z
  .array(karyaRelatedRefSchema)
  .max(CONTENT_LINK_CAP)
  .optional()
  .default([]);

/**
 * Payload usulan kind=new (form cepat: judul + credit).
 * `year` dan `sambas_connections` opsional sampai publish.
 */
export const newKaryaPayloadSchema = z
  .object({ ...karyaPayloadShared, related: relatedOptionalNoDefault })
  .strict()
  .superRefine(refineKaryaPayload);

/** Body admin create/update: year + sambas tetap opsional. */
export const karyaFieldsSchema = z
  .object({ ...karyaPayloadShared, related: relatedOptionalDefaultEmpty })
  .strict()
  .superRefine(refineKaryaPayload);

export const excerptPayloadSchema = z
  .object({
    kind: z.enum(KARYA_EXCERPT_KINDS),
    text: nonEmpty.max(100_000),
    language: z.string().trim().min(2).max(16).optional().nullable(),
    start_label: z.string().trim().max(80).optional().nullable(),
    end_label: z.string().trim().max(80).optional().nullable(),
    rights_status: z.enum(KARYA_EXCERPT_RIGHTS_STATUSES),
    rights_note: z.string().trim().max(1000).optional().nullable(),
    source_url: z.string().url().max(2000).optional().nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const gate = assertExcerptRights({
      text: data.text,
      rightsStatus: data.rights_status,
      rightsNote: data.rights_note,
    });
    if (!gate.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['text'],
        message: `${gate.code}: ${gate.message}`,
      });
    }
  });

export const submitKaryaContributionBodySchema = z
  .object({
    kind: z.enum(KARYA_CONTRIBUTION_KINDS),
    karya_id: z.string().min(1).max(26).optional().nullable(),
    payload: z.unknown(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.kind === 'new') {
      const parsed = newKaryaPayloadSchema.safeParse(data.payload);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ['payload', ...issue.path],
          });
        }
      }
      if (data.karya_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['karya_id'],
          message: 'kind=new tidak boleh menyertakan karya_id',
        });
      }
      return;
    }
    if (!data.karya_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['karya_id'],
        message: 'karya_id wajib untuk kind edit/excerpt',
      });
    }
    if (data.kind === 'edit') {
      const parsed = newKaryaPayloadSchema.safeParse(data.payload);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ['payload', ...issue.path],
          });
        }
      }
      return;
    }
    if (data.kind === 'excerpt') {
      const parsed = excerptPayloadSchema.safeParse(data.payload);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ['payload', ...issue.path],
          });
        }
      }
    }
  });

export const listKaryaQuerySchema = z.object({
  kind: z.enum(KARYA_KINDS).optional(),
  year: z.coerce.number().int().min(1800).max(2100).optional(),
  q: z.string().trim().max(100).optional(),
  language: z.string().trim().min(2).max(16).optional(),
  sambas_type: z.enum(KARYA_SAMBAS_CONNECTION_TYPES).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const rejectKaryaSchema = z.object({
  reason_code: z.enum([
    'missing_sambas',
    'invalid_metadata',
    'rights',
    'duplicate',
    'other',
  ]),
  reason_text: z.string().trim().max(500).nullish(),
});

export const revisionNoteSchema = z.object({
  note: z.string().trim().min(3).max(500),
});

export const contributionListQuerySchema = z.object({
  status: z.enum(['pending', 'needs_revision', 'approved', 'rejected']).optional(),
});
