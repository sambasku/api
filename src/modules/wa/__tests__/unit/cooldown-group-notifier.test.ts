import { describe, expect, it, vi } from 'vitest';
import { CooldownGroupNotifier } from '../../application/cooldown-group-notifier';

function memStore() {
  const m = new Map<string, Date>();
  return {
    get: async (k: string) => m.get(k) ?? null,
    touch: async (k: string, at = new Date()) => void m.set(k, at),
  };
}

const notice = { jenis: 'Klaim usaha', name: 'A', userId: 'u1', eventKey: 'usaha_claim_submitted' };

describe('CooldownGroupNotifier', () => {
  it('pesan kedua user+jenis sama dalam TTL ditahan; user/jenis lain lolos', async () => {
    const inner = { notify: vi.fn().mockResolvedValue(undefined) };
    const n = new CooldownGroupNotifier(inner, memStore(), 60_000);
    await n.notify(notice);
    await n.notify(notice);
    await n.notify({ ...notice, userId: 'u2' });
    await n.notify({ ...notice, eventKey: 'kreator_claim_submitted' });
    expect(inner.notify).toHaveBeenCalledTimes(3);
  });

  it('kirim lagi setelah TTL lewat', async () => {
    const inner = { notify: vi.fn().mockResolvedValue(undefined) };
    const store = memStore();
    const n = new CooldownGroupNotifier(inner, store, 60_000);
    await store.touch('proposal:usaha_claim_submitted:u1', new Date(Date.now() - 61_000));
    await n.notify(notice);
    expect(inner.notify).toHaveBeenCalledTimes(1);
  });

  it('store gagal tidak membatalkan kirim', async () => {
    const inner = { notify: vi.fn().mockResolvedValue(undefined) };
    const store = {
      get: vi.fn().mockRejectedValue(new Error('db')),
      touch: vi.fn().mockRejectedValue(new Error('db')),
    };
    await new CooldownGroupNotifier(inner, store, 60_000).notify(notice);
    expect(inner.notify).toHaveBeenCalledTimes(1);
  });
});

describe('formatExplorationGroupMessage', () => {
  it('potong nama panjang ke 80 karakter', async () => {
    const { formatExplorationGroupMessage } = await import('../../application/ports/exploration-group-notifier.port');
    const msg = formatExplorationGroupMessage({ jenis: 'X', name: 'a'.repeat(200), from: '@u' });
    expect(msg).toContain(`Nama: ${'a'.repeat(80)}...\n`);
  });
});
