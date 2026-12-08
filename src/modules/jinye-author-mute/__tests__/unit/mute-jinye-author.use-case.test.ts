import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MuteJinyeAuthorUseCase } from '../../application/use-cases/mute-jinye-author.use-case';
import type { JinyeAuthorMuteRepository } from '../../domain/repositories/jinye-author-mute.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';

const MUTER = '01JDMUTER000000000000000001';
const TARGET = '01JDTARGETMUTE000000000001';

function makeDeps(
  overrides: { target?: { id: string; deletedAt: Date | null } | null } = {},
) {
  const mutes = {
    create: vi.fn().mockResolvedValue({
      muterId: MUTER,
      mutedId: TARGET,
      createdAt: new Date('2026-12-08T00:00:00Z'),
    }),
    isMuted: vi.fn().mockResolvedValue(false),
  } as unknown as JinyeAuthorMuteRepository;

  const users = {
    findById: vi.fn().mockResolvedValue(
      'target' in overrides
        ? overrides.target
        : { id: TARGET, deletedAt: null },
    ),
  } as unknown as UserRepository;

  return { mutes, users };
}

describe('MuteJinyeAuthorUseCase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('anonim → ForbiddenError', async () => {
    const { mutes, users } = makeDeps();
    await expect(
      new MuteJinyeAuthorUseCase(mutes, users).execute(ANONIM_USER_ID, TARGET),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('self → BadRequestError', async () => {
    const { mutes, users } = makeDeps();
    await expect(
      new MuteJinyeAuthorUseCase(mutes, users).execute(MUTER, MUTER),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('user hilang → NotFoundError', async () => {
    const { mutes, users } = makeDeps({ target: null });
    await expect(
      new MuteJinyeAuthorUseCase(mutes, users).execute(MUTER, TARGET),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('mute baru → created true', async () => {
    const { mutes, users } = makeDeps();
    const result = await new MuteJinyeAuthorUseCase(mutes, users).execute(
      MUTER,
      TARGET,
    );
    expect(result.created).toBe(true);
    expect(result.mute.mutedId).toBe(TARGET);
  });

  it('dup → created false', async () => {
    const { mutes, users } = makeDeps();
    (mutes.isMuted as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    const result = await new MuteJinyeAuthorUseCase(mutes, users).execute(
      MUTER,
      TARGET,
    );
    expect(result.created).toBe(false);
  });
});
