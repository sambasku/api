import { describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENTS_LAST_SCAN_KEY,
  RunDueAchievementScanUseCase,
} from '../../application/use-cases/run-due-achievement-scan.use-case';

/** Script `pnpm scan:achievements` (Dagu) memanggil execute(now, { force: true }). */
function build(lastScanAt: string | null) {
  const achievement = { id: 'a1', code: 'x', criteria: { source: 'words' } };
  const repo = {
    listActiveForScan: vi.fn().mockResolvedValue([achievement]),
    findUnawardedCandidatesBatch: vi.fn().mockResolvedValue(new Map([['a1', ['u1', 'u2']]])),
  };
  const scanUseCase = { execute: vi.fn().mockResolvedValue({ awarded: 2 }) };
  const settings = {
    getValue: vi.fn().mockResolvedValue(lastScanAt),
    upsertMany: vi.fn().mockResolvedValue(undefined),
  };
  const uc = new RunDueAchievementScanUseCase(
    repo as never,
    scanUseCase as never,
    settings as never,
  );
  return { uc, settings };
}

describe('RunDueAchievementScanUseCase force (Dagu)', () => {
  const now = new Date('2026-12-17T00:00:00Z');
  const recent = new Date(now.getTime() - 60_000).toISOString();

  it('tanpa force: skip saat belum due', async () => {
    const { uc, settings } = build(recent);
    expect(await uc.execute(now)).toEqual({ scanned: 0, awarded: 0, ran: false });
    expect(settings.upsertMany).not.toHaveBeenCalled();
  });

  it('force: jalan walau belum due dan menulis last_scan_at', async () => {
    const { uc, settings } = build(recent);
    expect(await uc.execute(now, { force: true })).toEqual({ scanned: 2, awarded: 2, ran: true });
    const [rows] = settings.upsertMany.mock.calls[0] as unknown as [
      Array<{ key: string; value: string }>,
    ];
    expect(rows[0]).toMatchObject({ key: ACHIEVEMENTS_LAST_SCAN_KEY, value: now.toISOString() });
  });
});
