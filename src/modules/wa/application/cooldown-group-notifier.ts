import type { WaGroupNotifyCooldownStore } from '../infrastructure/wa-group-notify-cooldown.repository';
import {
  EXPLORATION_GROUP_EVENT_KEY,
  type ExplorationGroupNotice,
  type ExplorationGroupNotifier,
} from './ports/exploration-group-notifier.port';

/** Cooldown kabar grup per user per jenis usulan/klaim (anti-banjir). */
export const WA_PROPOSAL_GROUP_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Dekorator notifier: satu pesan per (eventKey, user) per TTL. Pesan yang
 * ditahan tidak mempengaruhi data (usulan tetap tersimpan). Tidak pernah
 * melempar.
 */
export class CooldownGroupNotifier implements ExplorationGroupNotifier {
  constructor(
    private readonly inner: ExplorationGroupNotifier,
    private readonly cooldown: WaGroupNotifyCooldownStore,
    private readonly ttlMs: number = WA_PROPOSAL_GROUP_COOLDOWN_MS,
  ) {}

  async notify(notice: ExplorationGroupNotice): Promise<void> {
    const key = `proposal:${notice.eventKey ?? EXPLORATION_GROUP_EVENT_KEY}:${notice.userId}`;
    try {
      const last = await this.cooldown.get(key);
      if (last && Date.now() - last.getTime() < this.ttlMs) return;
    } catch {
      // Lookup gagal: lanjut kirim.
    }
    await this.inner.notify(notice);
    try {
      await this.cooldown.touch(key);
    } catch {
      // Touch gagal: pesan sudah terkirim.
    }
  }
}
