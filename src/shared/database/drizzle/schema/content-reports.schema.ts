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

export const CONTENT_REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ContentReportStatus = (typeof CONTENT_REPORT_STATUSES)[number];

export const CONTENT_REPORT_TARGETS = [
  'comment',
  'place_comment',
  'event_comment',
  'karya_comment',
  'usaha_comment',
  'cuisine_comment',
  'photo_comment',
  'article_comment',
  'discussion',
  'chat_message',
  'user',
  'voice_participant',
] as const;
export type ContentReportTarget = (typeof CONTENT_REPORT_TARGETS)[number];

export const CONTENT_REPORT_REASONS = [
  'inappropriate',
  'sexual',
  'harassment',
  'hate_speech',
  'spam',
  'other',
] as const;
export type ContentReportReason = (typeof CONTENT_REPORT_REASONS)[number];

export const CONTENT_REPORT_RESOLUTIONS = ['dismissed', 'taken_down'] as const;
export type ContentReportResolution = (typeof CONTENT_REPORT_RESOLUTIONS)[number];

export type ContentReportEvidenceRow = {
  url: string;
  provider_file_id: string;
};

/** Snapshot bukti saat laporan dikirim (JSON). */
export interface ContentReportSnapshot {
  owner_id: string;
  body: string | null;
  image_urls: string[] | null;
  status: string | null;
  username: string | null;
  display_name: string | null;
}

/**
 * Laporan UGC generik (komentar, diskusi, chat, profil, voice).
 * Hapus konten tetap lewat aksi admin yang sudah ada - resolve hanya tutup laporan.
 */
export const contentReports = sqliteTable(
  'content_reports',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    targetType: text('target_type', { enum: CONTENT_REPORT_TARGETS }).notNull(),
    targetId: text('target_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reasonCode: text('reason_code', { enum: CONTENT_REPORT_REASONS }).notNull(),
    note: text('note'),
    targetSnapshot: text('target_snapshot', { mode: 'json' }).$type<ContentReportSnapshot | null>(),
  /** Bukti screenshot dari pelapor (hanya laporan profil / target user). */
    reporterEvidence: text('reporter_evidence', { mode: 'json' })
      .$type<ContentReportEvidenceRow[]>()
      .notNull()
      .default([]),
    status: text('status', {
      enum: CONTENT_REPORT_STATUSES,
    })
      .notNull()
      .default('open'),
    resolution: text('resolution', { enum: CONTENT_REPORT_RESOLUTIONS }),
    resolutionNote: text('resolution_note'),
    resolvedBy: text('resolved_by'),
    resolvedAt: integer('resolved_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    index('content_reports_status_id_idx').on(t.status, t.id),
    index('content_reports_target_idx').on(t.targetType, t.targetId, t.status),
    uniqueIndex('content_reports_open_user_uidx')
      .on(t.targetType, t.targetId, t.userId)
      .where(sql`${t.status} = 'open'`),
  ],
);
