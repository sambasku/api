import { afterEach, describe, expect, it, vi } from 'vitest';
import { GetJinyeCreateQuotaUseCase } from '../../application/use-cases/get-jinye-create-quota.use-case';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

function repo(overrides: Partial<JinyeRepository> = {}): JinyeRepository {
  return {
    findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
    ...overrides,
  } as unknown as JinyeRepository;
}

describe('GetJinyeCreateQuotaUseCase', () => {
  const env = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = env;
  });

  it('staging: kuota tidak ditegakkan, selalu siap', async () => {
    process.env.NODE_ENV = 'staging';
    const find = vi.fn(async () => new Date());
    const uc = new GetJinyeCreateQuotaUseCase(repo({ findLatestQuotaConsumingCreatedAtByUser: find }));
    const out = await uc.execute('u1');
    expect(out.availableAt).toBeNull();
    expect(out.cooldownSeconds).toBe(300);
    expect(find).not.toHaveBeenCalled();
  });

  it('belum pernah create: siap', async () => {
    process.env.NODE_ENV = 'test';
    const uc = new GetJinyeCreateQuotaUseCase(repo());
    const out = await uc.execute('u1');
    expect(out.availableAt).toBeNull();
    expect(out.lastCreatedAt).toBeNull();
  });

  it('create 30 detik lalu: available_at ~4,5 menit lagi', async () => {
    process.env.NODE_ENV = 'test';
    const now = new Date('2026-01-01T12:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const last = new Date(now.getTime() - 30_000);
    const uc = new GetJinyeCreateQuotaUseCase(
      repo({
        findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => last),
      }),
    );
    const out = await uc.execute('u1');
    expect(out.lastCreatedAt).toBe(last.toISOString());
    expect(out.availableAt).toBe(
      new Date(last.getTime() + 5 * 60 * 1000).toISOString(),
    );
    vi.useRealTimers();
  });

  it('create >5 menit lalu: siap', async () => {
    process.env.NODE_ENV = 'test';
    const last = new Date(Date.now() - 6 * 60 * 1000);
    const uc = new GetJinyeCreateQuotaUseCase(
      repo({
        findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => last),
      }),
    );
    const out = await uc.execute('u1');
    expect(out.availableAt).toBeNull();
    expect(out.lastCreatedAt).toBe(last.toISOString());
  });
});