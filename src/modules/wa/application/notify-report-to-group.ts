import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import type { ContentReportTarget } from '@/shared/database/drizzle/schema/content-reports.schema';
import {
  BUG_REPORT_GROUP_EVENT_KEY,
  UGC_REPORT_GROUP_EVENT_KEY,
  type ExplorationGroupNotifier,
} from './ports/exploration-group-notifier.port';

export { BUG_REPORT_GROUP_EVENT_KEY, UGC_REPORT_GROUP_EVENT_KEY };

const CONTENT_REPORT_SUBTITLES: Record<ContentReportTarget, string> = {
  comment: 'Komentar',
  place_comment: 'Komentar wisata',
  event_comment: 'Komentar acara',
  karya_comment: 'Komentar karya',
  usaha_comment: 'Komentar usaha',
  cuisine_comment: 'Komentar kuliner',
  photo_comment: 'Komentar foto',
  discussion: 'Diskusi',
  chat_message: 'Chat',
  user: 'Profil',
  voice_participant: 'Voice',
};

/** Teks grup WA: heading + subtitle, tanpa detail isi. */
export function formatUgcReportGroupText(subtitle: string): string {
  const line = subtitle.trim() || 'UGC';
  return `Ada laporan baru.\n${line}`;
}

export function contentReportSubtitle(targetType: ContentReportTarget): string {
  return CONTENT_REPORT_SUBTITLES[targetType] ?? 'UGC';
}

/**
 * Kabar singkat laporan ke grup WA. Gagal kirim tidak melempar.
 * `jenis`/`name` wajib di port; body pakai `text` (lewati format Nama/Dari).
 */
export async function notifyReportToGroup(
  notifier: ExplorationGroupNotifier | undefined,
  input: {
    subtitle: string;
    userId?: string | null;
    eventKey?: string;
  },
): Promise<void> {
  if (!notifier) return;
  const subtitle = input.subtitle.trim() || 'UGC';
  try {
    await notifier.notify({
      jenis: subtitle,
      name: '-',
      userId: input.userId?.trim() || ANONIM_USER_ID,
      text: formatUgcReportGroupText(subtitle),
      eventKey: input.eventKey ?? UGC_REPORT_GROUP_EVENT_KEY,
    });
  } catch {
    // Gagal kirim grup tidak membatalkan laporan.
  }
}
