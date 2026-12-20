import { describe, it, expect, vi } from 'vitest';
import { MerangkaiUseCases } from '../../application/merangkai.use-cases';
import type { MerangkaiRepository, MerangkaiSessionRecord } from '../../domain/repositories/merangkai.repository';

function session(overrides: Partial<MerangkaiSessionRecord> = {}): MerangkaiSessionRecord {
  const now = new Date('2026-01-01T12:00:00Z');
  return {
    id: 'sess1',
    viewerKey: 'd:dev',
    mode: 'challenge',
    status: 'in_progress',
    board: Array(36).fill('A'),
    found: [],
    privateState: { pool_normalized: ['KATA'], reserve_queue: [] },
    targetCount: 5,
    endsAt: new Date('2026-01-01T12:01:00Z'),
    comboStreak: 0,
    lastWordAt: null,
    expiresAt: new Date(now.getTime() + 3600_000),
    dailyDate: null,
    refillStyle: 'replace',
    ...overrides,
  };
}

const TEST_DAILY_SECRET = 'test-merangkai-daily-secret';

describe('MerangkaiUseCases submit throttle', () => {
  it('returns SUBMIT_THROTTLED when session submit cap reached', async () => {
    const row = session();
    const repo = {
      findSubmit: vi.fn(async () => null),
      findSession: vi.fn(async () => row),
      countSubmitsSince: vi.fn(async () => 300),
    } as unknown as MerangkaiRepository;

    const uc = new MerangkaiUseCases(repo, TEST_DAILY_SECRET);
    const res = await uc.submitWord({
      sessionId: row.id,
      viewerKey: row.viewerKey,
      submitId: '01MERANGKAISUBMITCAP01',
      cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }],
      now: new Date('2026-01-01T12:00:00Z'),
    });

    expect(res).toEqual({ ok: false, code: 'SUBMIT_THROTTLED' });
  });
});

describe('MerangkaiUseCases syncSessionLifecycle', () => {
  it('GET session marks challenge lost when endsAt passed', async () => {
    const row = session({
      endsAt: new Date('2026-01-01T11:59:00Z'),
    });
    const updateSession = vi.fn(async () => {});
    const repo = {
      findSession: vi.fn(async () => row),
      updateSession,
    } as unknown as MerangkaiRepository;

    const uc = new MerangkaiUseCases(repo, TEST_DAILY_SECRET);
    const wire = await uc.getSession({
      sessionId: row.id,
      viewerKey: row.viewerKey,
      now: new Date('2026-01-01T12:00:00Z'),
    });

    expect(updateSession).toHaveBeenCalledOnce();
    expect(wire.status).toBe('lost');
    expect(wire.seconds_remaining).toBe(0);
  });
});