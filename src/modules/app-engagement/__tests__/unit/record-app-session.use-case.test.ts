import { describe, expect, it, vi } from 'vitest';
import { ValidationError } from '@/shared/errors/app-error';
import { RecordAppSessionUseCase } from '../../application/use-cases/record-app-session.use-case';
import type { AppEngagementRepository } from '../../domain/repositories/app-engagement.repository';

function repo(): AppEngagementRepository {
  return {
    insertSession: vi.fn().mockResolvedValue(undefined),
    getStats: vi.fn(),
    getTopUsers: vi.fn(),
  };
}

describe('RecordAppSessionUseCase', () => {
  it('menolak tanpa device id', async () => {
    const useCase = new RecordAppSessionUseCase(repo());
    await expect(
      useCase.execute({
        deviceId: '',
        userId: null,
        startedAt: new Date('2026-01-01T10:00:00+07:00'),
        endedAt: new Date('2026-01-01T10:05:00+07:00'),
        durationSec: 300,
        platform: 'android',
        appVersion: null,
        appFlavor: null,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('menyimpan sesi valid', async () => {
    const r = repo();
    const useCase = new RecordAppSessionUseCase(r);
    const started = new Date('2026-01-01T10:00:00+07:00');
    const ended = new Date('2026-01-01T10:05:00+07:00');
    const out = await useCase.execute({
      deviceId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      userId: '01USER',
      startedAt: started,
      endedAt: ended,
      durationSec: 300,
      platform: 'ios',
      appVersion: '1.0.0',
      appFlavor: 'production',
    });
    expect(out.id).toBeTruthy();
    expect(r.insertSession).toHaveBeenCalledOnce();
  });
});