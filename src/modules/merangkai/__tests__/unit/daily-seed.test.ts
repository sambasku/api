import { describe, it, expect } from 'vitest';
import { hashSeedString, merangkaiDailyRng } from '../../domain/daily-seed';

describe('merangkaiDailyRng', () => {
  it('is deterministic for same date and secret', () => {
    const a = merangkaiDailyRng('2026-12-20', 'secret-a');
    const b = merangkaiDailyRng('2026-12-20', 'secret-a');
    expect(a()).toBe(b());
    expect(a()).toBe(b());
  });

  it('differs when date or secret changes', () => {
    const seqA = merangkaiDailyRng('2026-12-20', 'secret-a');
    const seqB = merangkaiDailyRng('2026-12-21', 'secret-a');
    expect(seqA()).not.toBe(seqB());
  });

  it('hashSeedString is stable', () => {
    expect(hashSeedString('x')).toBe(hashSeedString('x'));
  });
});