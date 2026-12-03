import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import type { ContentReportTarget } from '@/shared/database/drizzle/schema/content-reports.schema';
import {
  BUG_REPORT_GROUP_EVENT_KEY,
  UGC_REPORT_GROUP_EVENT_KEY,
  type ExplorationGroupNotifier,
} from './ports/exploration-group-notifier.port';
import type { WaGroupNotifyCooldownStore } from '../infrastructure/wa-group-notify-cooldown.repository';

export { BUG_REPORT_GROUP_EVENT_KEY, UGC_REPORT_GROUP_EVENT_KEY };

/** Cooldown kabar grup per target laporan (pile-on). */
export const WA_REPORT_GROUP_DEDUPE_TTL_MS = 15 * 60 * 1000;

const CONTENT_REPORT_SUBTITLES: Record<ContentReportTarget, string> = {
  comment: 'Komentar',
  place_comment: 'Komentar wisata',
  event_comment: 'Komentar acara',
  karya_comment: 'Komentar karya',
  usaha_comment: 'Komentar usaha',
  cuisine_comment: 'Komentar kuliner',
  photo_comment: 'Komentar foto',
  article_comment: 'Komentar artikel',
  discussion: 'Diskusi',
  chat_message: 'Chat',
  user: 'Profil',
  voice_participant: 'Voice',
};

export type ReportGroupCooldown = WaGroupNotifyCooldownStore & {
  ttlMs: number;
};

/** Teks grup WA: heading + subtitle, tanpa detail isi. */
export function formatUgcReportGroupText(subtitle: string): string {
  const line = subtitle.trim() || 'UGC';
  return `Ada laporan baru.\n${line}`;
}

export function contentReportSubtitle(targetType: ContentReportTarget): string {
  return CONTENT_REPORT_SUBTITLES[targetType] ?? 'UGC';
}

/** Key dedupe stabil: `report:{scope}:{targetId}` */
export function reportGroupDedupeKey(scope: string, targetId: string): string {
  return `report:${scope.trim()}:${targetId.trim()}`;
}

/**
 * Kabar singkat laporan ke grup WA. Gagal kirim tidak melempar.
 * Bila `dedupeKey` + cooldown: skip bila masih dalam TTL.
 */
export async function notifyReportToGroup(
  notifier: ExplorationGroupNotifier | undefined,
  input: {
    subtitle: string;
    userId?: string | null;
    eventKey?: string;
    dedupeKey?: string;
  },
  cooldown?: ReportGroupCooldown,
): Promise<void> {
  if (!notifier) return;
  const subtitle = input.subtitle.trim() || 'UGC';
  const dedupeKey = input.dedupeKey?.trim() || '';

  if (dedupeKey && cooldown && cooldown.ttlMs > 0) {
    try {
      const last = await cooldown.get(dedupeKey);
      if (last && Date.now() - last.getTime() < cooldown.ttlMs) {
        return;
      }
    } catch {
      // Lookup gagal: lanjut kirim.
    }
  }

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
    return;
  }

  if (dedupeKey && cooldown) {
    try {
      await cooldown.touch(dedupeKey);
    } catch {
      // Touch gagal: laporan sudah terkirim.
    }
  }
}
