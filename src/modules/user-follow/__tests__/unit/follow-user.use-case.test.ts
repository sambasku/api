import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FollowUserUseCase,
  type FollowUserNotifyDeps,
} from '../../application/use-cases/follow-user.use-case';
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
  displayName: 'Siti',
  deletedAt: null,
  isActive: true,
};

const actorUser = {
  id: ACTOR,
  username: 'budi',
  displayName: 'Budi',
};

function makeNotify() {
  return {
    inbox: { execute: vi.fn().mockResolvedValue(undefined) },
    push: { execute: vi.fn().mockResolvedValue(undefined) },
    users: {
      findById: vi.fn().mockResolvedValue(actorUser),
    },
  } as unknown as FollowUserNotifyDeps;
}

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
    const notify = makeNotify();
    const result = await new FollowUserUseCase(
      follows,
      makeUsers(),
      blocks,
      notify,
    ).execute(ACTOR, 'siti');
    expect(blocks.isBlockedEitherWay).toHaveBeenCalledWith(ACTOR, TARGET);
    expect(follows.create).toHaveBeenCalledWith(ACTOR, TARGET);
    expect(result.created).toBe(true);
    expect(result.username).toBe('siti');
    expect(result.follow.notifyBekesah).toBe(false);
    expect(notify.inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: TARGET,
        type: 'user_followed',
        targetKind: 'user',
        targetId: ACTOR,
        actorId: ACTOR,
        body: 'Budi mengikuti kamu.',
        actionKind: 'user',
        actionValue: 'budi',
        refreshOnConflict: true,
      }),
    );
    expect(notify.push.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: TARGET,
        actorId: ACTOR,
        body: 'Budi mengikuti kamu.',
        data: expect.objectContaining({
          type: 'user_followed',
          action_value: 'budi',
        }),
      }),
    );
  });

  it('sudah mengikuti → created false, tanpa notif', async () => {
    const follows = makeFollows(false);
    const notify = makeNotify();
    const result = await new FollowUserUseCase(
      follows,
      makeUsers(),
      makeBlocks(),
      notify,
    ).execute(ACTOR, 'siti');
    expect(result.created).toBe(false);
    expect(notify.inbox.execute).not.toHaveBeenCalled();
    expect(notify.push.execute).not.toHaveBeenCalled();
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
