import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';

export interface ResolveDiscussionNotifyRecipientsInput {
  /** Penulis komentar / aksi baru - tidak menerima notifikasi. */
  actorId: string;
  /** Pemilik entitas (mis. words.created_by); null/undefined diabaikan. */
  ownerUserId?: string | null;
  /** Penulis komentar induk saat balasan (`parent_id`); null/undefined = top-level. */
  parentAuthorUserId?: string | null;
}

const SYSTEM_USER_IDS = new Set([ANONIM_USER_ID, CSV_IMPORTER_USER_ID]);

/**
 * Pemilik konten + (jika balasan) penulis induk saja; buang aktor dan user sistem.
 * Generik untuk komentar kata, Jinye, welcome, dll.
 */
export function resolveDiscussionNotifyRecipients(
  input: ResolveDiscussionNotifyRecipientsInput,
): string[] {
  const ids = new Set<string>();
  if (input.ownerUserId) ids.add(input.ownerUserId);
  if (input.parentAuthorUserId) ids.add(input.parentAuthorUserId);

  ids.delete(input.actorId);
  for (const systemId of SYSTEM_USER_IDS) {
    ids.delete(systemId);
  }
  return [...ids];
}