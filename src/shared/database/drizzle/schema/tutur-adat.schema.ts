import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

/** Katalog kategori Tutur Adat (serapah, pantan, punji, syair, lainnya). */
export const tuturAdatCategories = sqliteTable(
  'tutur_adat_categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    status: text('status', {
      enum: ['published', 'archived'],
    })
      .notNull()
      .default('published'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('tutur_adat_categories_status_idx').on(t.status),
    index('tutur_adat_categories_sort_idx').on(t.sortOrder),
  ],
);

/** Tag bebas, dibuat on-the-fly saat simpan entri (slug normalisasi unik). */
export const tuturAdatTags = sqliteTable(
  'tutur_adat_tags',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('tutur_adat_tags_slug_uidx').on(t.slug),
    index('tutur_adat_tags_name_idx').on(t.name),
  ],
);

export const TUTUR_ADAT_ENTRY_STATUSES = [
  'draft',
  'published',
  'archived',
] as const;
export type TuturAdatEntryStatus = (typeof TUTUR_ADAT_ENTRY_STATUSES)[number];

/** Entri Tutur Adat (markdown singkat). */
export const tuturAdatEntries = sqliteTable(
  'tutur_adat_entries',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    bodyMd: text('body_md').notNull(),
    /** body_md dilucuti markdown (app-side) untuk FTS. */
    bodyText: text('body_text').notNull().default(''),
    categoryId: text('category_id')
      .notNull()
      .references(() => tuturAdatCategories.id),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    status: text('status', { enum: TUTUR_ADAT_ENTRY_STATUSES })
      .notNull()
      .default('draft'),
    publishedAt: integer('published_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
    deletedBy: text('deleted_by').references(() => users.id),
  },
  (t) => [
    uniqueIndex('tutur_adat_entries_slug_uidx').on(t.slug),
    index('tutur_adat_entries_category_idx').on(t.categoryId),
    index('tutur_adat_entries_status_idx').on(t.status),
    index('tutur_adat_entries_status_published_idx').on(
      t.status,
      t.publishedAt,
    ),
    index('tutur_adat_entries_created_by_idx').on(t.createdBy),
  ],
);

/** Relasi banyak-ke-banyak entri <-> tag. */
export const tuturAdatEntryTags = sqliteTable(
  'tutur_adat_entry_tags',
  {
    entryId: text('entry_id')
      .notNull()
      .references(() => tuturAdatEntries.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tuturAdatTags.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('tutur_adat_entry_tags_entry_idx').on(t.entryId),
    index('tutur_adat_entry_tags_tag_idx').on(t.tagId),
  ],
);

export const TUTUR_ADAT_CONTRIBUTION_KINDS = ['new', 'edit'] as const;
export type TuturAdatContributionKind =
  (typeof TUTUR_ADAT_CONTRIBUTION_KINDS)[number];

export const TUTUR_ADAT_CONTRIBUTION_STATUSES = [
  'pending',
  'needs_revision',
  'approved',
  'rejected',
] as const;
export type TuturAdatContributionStatus =
  (typeof TUTUR_ADAT_CONTRIBUTION_STATUSES)[number];

/**
 * Usulan entri Tutur Adat. kind=new = entri baru,
 * kind=edit = usulan perubahan entri existing (entryId wajib).
 */
export const tuturAdatContributions = sqliteTable(
  'tutur_adat_contributions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: text('kind', { enum: TUTUR_ADAT_CONTRIBUTION_KINDS }).notNull(),
    /** Target entri. Null hanya untuk kind=new. */
    entryId: text('entry_id').references(() => tuturAdatEntries.id),
    payloadJson: text('payload_json').notNull(),
    /** Stale check: updatedAt entri saat usulan dibuat (kind=edit). */
    baseUpdatedAt: integer('base_updated_at', { mode: 'timestamp' }),
    status: text('status', { enum: TUTUR_ADAT_CONTRIBUTION_STATUSES })
      .notNull()
      .default('pending'),
    /** Entri resmi hasil approval (kind=new). */
    resultEntryId: text('result_entry_id'),
    revisionNote: text('revision_note'),
    rejectReasonCode: text('reject_reason_code'),
    rejectReasonText: text('reject_reason_text'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('tutur_adat_contributions_user_status_idx').on(t.userId, t.status),
    index('tutur_adat_contributions_status_created_idx').on(
      t.status,
      t.createdAt,
    ),
    index('tutur_adat_contributions_entry_idx').on(t.entryId, t.status),
    uniqueIndex('tutur_adat_contributions_active_edit_uidx')
      .on(t.entryId, t.userId)
      .where(
        sql`${t.kind} = 'edit' and ${t.status} in ('pending','needs_revision')`,
      ),
  ],
);

export const TUTUR_ADAT_COMMENT_STATUSES = [
  'published',
  'taken_down',
  'deleted_by_author',
] as const;
export type TuturAdatCommentStatus =
  (typeof TUTUR_ADAT_COMMENT_STATUSES)[number];

/**
 * Komentar Tutur Adat. Post-moderation:
 * create -> published; admin takedown; penulis hapus sendiri.
 */
export const tuturAdatComments = sqliteTable(
  'tutur_adat_comments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    entryId: text('entry_id')
      .notNull()
      .references(() => tuturAdatEntries.id, { onDelete: 'cascade' }),
    /** null = komentar utama; non-null = balasan (parent harus top-level). */
    parentId: text('parent_id'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull(),
    /** Teks asli sebelum blocklist; null jika tidak disensor. */
    bodyOriginal: text('body_original'),
    imageUrl: text('image_url'),
    status: text('status', { enum: TUTUR_ADAT_COMMENT_STATUSES })
      .notNull()
      .default('published'),
    reviewedBy: text('reviewed_by').references(() => users.id),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('tutur_adat_comments_entry_status_idx').on(
      t.entryId,
      t.status,
      t.id,
    ),
    index('tutur_adat_comments_entry_parent_idx').on(
      t.entryId,
      t.parentId,
      t.id,
    ),
    index('tutur_adat_comments_parent_created_idx').on(
      t.parentId,
      t.createdAt,
      t.id,
    ),
    index('tutur_adat_comments_user_status_idx').on(t.userId, t.status, t.id),
  ],
);

/** Snapshot body komentar tayang sebelum setiap edit (cap 50 di use case). */
export const tuturAdatCommentRevisions = sqliteTable(
  'tutur_adat_comment_revisions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    commentId: text('comment_id')
      .notNull()
      .references(() => tuturAdatComments.id, { onDelete: 'cascade' }),
    editorId: text('editor_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('tutur_adat_comment_revisions_comment_idx').on(
      t.commentId,
      t.createdAt,
    ),
  ],
);

/**
 * Snapshot entri SEBELUM setiap perubahan oleh admin (edit langsung
 * atau approve usulan). Admin-only, tidak diekspos publik. Pola
 * article_revisions. Restore versi lama juga menulis revisi baru.
 */
export const tuturAdatEntryRevisions = sqliteTable(
  'tutur_adat_entry_revisions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    entryId: text('entry_id')
      .notNull()
      .references(() => tuturAdatEntries.id, { onDelete: 'cascade' }),
    editorId: text('editor_id')
      .notNull()
      .references(() => users.id),
    /** Asal revisi: usulan yang di-approve (null = edit langsung admin). */
    contributionId: text('contribution_id'),
    title: text('title').notNull(),
    bodyMd: text('body_md').notNull(),
    categoryId: text('category_id').notNull(),
    /** JSON array slug tag saat snapshot. */
    tagsJson: text('tags_json').notNull().default('[]'),
    changeNote: text('change_note'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('tutur_adat_entry_revisions_entry_created_idx').on(
      t.entryId,
      t.createdAt,
    ),
  ],
);

/** Clap entri per user (Medium: 0-50 per user per entri; baris dihapus saat 0). */
export const tuturAdatClaps = sqliteTable(
  'tutur_adat_claps',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    entryId: text('entry_id')
      .notNull()
      .references(() => tuturAdatEntries.id, { onDelete: 'cascade' }),
    count: integer('count').notNull().default(1),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('tutur_adat_claps_user_entry_uidx').on(t.userId, t.entryId),
    index('tutur_adat_claps_entry_idx').on(t.entryId),
    index('tutur_adat_claps_user_idx').on(t.userId, t.id),
  ],
);

export const TUTUR_ADAT_REPORT_TARGETS = ['entry', 'comment'] as const;
export type TuturAdatReportTarget = (typeof TUTUR_ADAT_REPORT_TARGETS)[number];

export const TUTUR_ADAT_REPORT_REASONS = [
  'inappropriate',
  'sexual',
  'harassment',
  'hate_speech',
  'misinformation',
  'spam',
  'other',
] as const;
export type TuturAdatReportReason = (typeof TUTUR_ADAT_REPORT_REASONS)[number];

/**
 * Laporan pengguna atas entri/komentar Tutur Adat (pola article_reports).
 */
export const tuturAdatReports = sqliteTable(
  'tutur_adat_reports',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    targetType: text('target_type', {
      enum: TUTUR_ADAT_REPORT_TARGETS,
    }).notNull(),
    targetId: text('target_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    reasonCode: text('reason_code', {
      enum: TUTUR_ADAT_REPORT_REASONS,
    }).notNull(),
    note: text('note'),
    status: text('status', {
      enum: ['open', 'resolved', 'dismissed'],
    })
      .notNull()
      .default('open'),
    resolution: text('resolution', {
      enum: ['dismissed', 'taken_down'],
    }),
    resolutionNote: text('resolution_note'),
    resolvedBy: text('resolved_by'),
    resolvedAt: integer('resolved_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('tutur_adat_reports_status_id_idx').on(t.status, t.id),
    index('tutur_adat_reports_target_idx').on(
      t.targetType,
      t.targetId,
      t.status,
    ),
    uniqueIndex('tutur_adat_reports_open_user_uidx')
      .on(t.targetType, t.targetId, t.userId)
      .where(sql`${t.status} = 'open'`),
  ],
);
