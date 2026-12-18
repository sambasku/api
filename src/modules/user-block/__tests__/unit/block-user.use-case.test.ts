import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BlockUserUseCase } from '../../application/use-cases/block-user.use-case';
import type { UserBlockRepository } from '../../domain/repositories/user-block.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';

const BLOCKER = '01JDBLOCKER000000000000001';
const TARGET = '01JDTARGET0000000000000001';

function makeDeps(overrides: { target?: { id: string; deletedAt: Date | null } | null } = {}) {
  const blocks = {
    create: vi.fn().mockResolvedValue({
      blockerId: BLOCKER,
      blockedId: TARGET,
      createdAt: new Date('2026-10-25T00:00:00Z'),
    }),
    isBlocked: vi.fn().mockResolvedValue(false),
  } as unknown as UserBlockRepository;

  const users = {
    findById: vi.fn().mockResolvedValue(
      'target' in overrides
        ? overrides.target
        : { id: TARGET, deletedAt: null },
    ),
  } as unknown as UserRepository;

  const follows = {
    deleteBetween: vi.fn().mockResolvedValue(undefined),
  };

  return { blocks, users, follows };
}

describe('BlockUserUseCase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('anonim → ForbiddenError', async () => {
    const { blocks, users, follows } = makeDeps();
    await expect(
      new BlockUserUseCase(blocks, users, follows).execute(ANONIM_USER_ID, TARGET),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blokir diri sendiri → BadRequest', async () => {
    const { blocks, users, follows } = makeDeps();
    await expect(
      new BlockUserUseCase(blocks, users, follows).execute(BLOCKER, BLOCKER),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('target tidak ada → NotFound', async () => {
    const { blocks, users, follows } = makeDeps({ target: null });
    await expect(
      new BlockUserUseCase(blocks, users, follows).execute(BLOCKER, TARGET),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(follows.deleteBetween).not.toHaveBeenCalled();
  });

  it('sukses create', async () => {
    const { blocks, users, follows } = makeDeps();
    const result = await new BlockUserUseCase(blocks, users, follows).execute(BLOCKER, TARGET);
    expect(blocks.create).toHaveBeenCalledWith(BLOCKER, TARGET);
    expect(result.block.blockedId).toBe(TARGET);
    expect(result.created).toBe(true);
    expect(follows.deleteBetween).toHaveBeenCalledWith(BLOCKER, TARGET);
  });

  it('duplikat → created false', async () => {
    const { blocks, users, follows } = makeDeps();
    (blocks.isBlocked as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    const result = await new BlockUserUseCase(blocks, users, follows).execute(BLOCKER, TARGET);
    expect(result.created).toBe(false);
    expect(follows.deleteBetween).toHaveBeenCalledWith(BLOCKER, TARGET);
  });
});
