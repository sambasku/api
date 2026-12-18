import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FollowUserUseCase } from '../../application/use-cases/follow-user.use-case';
import { UnfollowUserUseCase } from '../../application/use-cases/unfollow-user.use-case';
import { UpdateFollowNotifyUseCase } from '../../application/use-cases/update-follow-notify.use-case';
import { ListFollowingUseCase } from '../../application/use-cases/list-follows.use-case';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';

const ACTOR = '01JDFOLLOWER0000000000001';
const TARGET = '01JDFOLLOWEE000000000001';

const targetUser = {
  id: TARGET,
  username: 'siti',
  deletedAt: null,
  isActive: true,
};

function makeFollows(created = true) {
  return {
    create: vi.fn().mockResolvedValue({
      follow: {
        followerId: ACTOR,
        followeeId: TARGET,
        notifyBekesah: false,
        createdAt: new Date('2026-12-18T00:00:00Z'),
      },
      created,
    }),
    delete: vi.fn().mockResolvedValue(true),
    updateNotify: vi.fn().mockResolvedValue({
      followerId: ACTOR,
      followeeId: TARGET,
      notifyBekesah: true,
      createdAt: new Date('2026-12-18T00:00:00Z'),
    }),
    listFollowing: vi.fn(),
  } as unknown as UserFollowRepository;
}

function makeUsers(user: typeof targetUser | null = targetUser) {
  return {
    findByUsername: vi.fn().mockResolvedValue(user),
  } as unknown as UserRepository;
}

function makeBlocks(blocked = false) {
  return {
    isBlockedEitherWay: vi.fn().mockResolvedValue(blocked),
  } as unknown as Pick<UserBlockRepository, 'isBlockedEitherWay'>;
}

describe('FollowUserUseCase', () => {
  beforeEach(() => vi.clearAllMocks());

  it('anonim → ForbiddenError', async () => {
    const follows = makeFollows();
    await expect(
      new FollowUserUseCase(follows, makeUsers(), makeBlocks()).execute(ANONIM_USER_ID, 'siti'),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(follows.create).not.toHaveBeenCalled();
  });

  it('ikuti diri sendiri → BadRequest', async () => {
    const follows = makeFollows();
    const users = makeUsers({ ...targetUser, id: ACTOR, username: 'aku' });
    await expect(
      new FollowUserUseCase(follows, users, makeBlocks()).execute(ACTOR, 'aku'),
    ).rejects.toMatchObject({ errorCode: 'CANNOT_FOLLOW_SELF' });
  });

  it('target tidak ada → NotFound', async () => {
    const follows = makeFollows();
    await expect(
      new FollowUserUseCase(follows, makeUsers(null), makeBlocks()).execute(ACTOR, 'hilang'),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(follows.create).not.toHaveBeenCalled();
  });

  it('akun sistem → BadRequest', async () => {
    const follows = makeFollows();
    const users = makeUsers({
      ...targetUser,
      id: ANONIM_USER_ID,
      username: 'anonim',
    });
    await expect(
      new FollowUserUseCase(follows, users, makeBlocks()).execute(ACTOR, 'anonim'),
    ).rejects.toMatchObject({ errorCode: 'CANNOT_FOLLOW_SYSTEM' });
  });

  it('blokir salah satu arah → 403', async () => {
    const follows = makeFollows();
    await expect(
      new FollowUserUseCase(follows, makeUsers(), makeBlocks(true)).execute(ACTOR, 'siti'),
    ).rejects.toMatchObject({ errorCode: 'USER_BLOCKED', statusCode: 403 });
    expect(follows.create).not.toHaveBeenCalled();
  });

  it('sukses create', async () => {
    const follows = makeFollows();
    const blocks = makeBlocks();
    const result = await new FollowUserUseCase(follows, makeUsers(), blocks).execute(
      ACTOR,
      'siti',
    );
    expect(blocks.isBlockedEitherWay).toHaveBeenCalledWith(ACTOR, TARGET);
    expect(follows.create).toHaveBeenCalledWith(ACTOR, TARGET);
    expect(result.created).toBe(true);
    expect(result.username).toBe('siti');
    expect(result.follow.notifyBekesah).toBe(false);
  });

  it('sudah mengikuti → created false', async () => {
    const follows = makeFollows(false);
    const result = await new FollowUserUseCase(follows, makeUsers(), makeBlocks()).execute(
      ACTOR,
      'siti',
    );
    expect(result.created).toBe(false);
  });
});

describe('UnfollowUserUseCase', () => {
  it('berhenti mengikuti meski belum mengikuti', async () => {
    const follows = makeFollows();
    (follows.delete as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    const result = await new UnfollowUserUseCase(follows, makeUsers()).execute(ACTOR, 'siti');
    expect(follows.delete).toHaveBeenCalledWith(ACTOR, TARGET);
    expect(result.username).toBe('siti');
  });
});

describe('UpdateFollowNotifyUseCase', () => {
  it('belum mengikuti → NotFound', async () => {
    const follows = makeFollows();
    (follows.updateNotify as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(
      new UpdateFollowNotifyUseCase(follows, makeUsers()).execute(ACTOR, 'siti', true),
    ).rejects.toMatchObject({ errorCode: 'NOT_FOLLOWING' });
  });
});

describe('ListFollowingUseCase', () => {
  it('kursor rusak → BadRequest', async () => {
    const follows = makeFollows();
    await expect(
      new ListFollowingUseCase(follows, makeUsers()).execute('siti', 20, 'bukan-kursor'),
    ).rejects.toMatchObject({ errorCode: 'INVALID_CURSOR' });
    expect(follows.listFollowing).not.toHaveBeenCalled();
  });
});
