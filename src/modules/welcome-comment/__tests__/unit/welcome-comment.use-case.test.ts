import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/shared/errors/app-error';
import {
  CreateWelcomeCommentUseCase,
  ListWelcomeCommentsUseCase,
} from '../../application/use-cases/welcome-comment.use-cases';
import type { WelcomeComment } from '../../domain/entities/welcome-comment.entity';
import type { WelcomeCommentRepository } from '../../domain/repositories/welcome-comment.repository';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn(async () => undefined),
}));

vi.mock('@/shared/moderation/assert-ugc-text-quality-with-strike', () => ({
  assertUgcTextQualityWithStrike: vi.fn(async (text: string) => text),
}));

vi.mock(
  '@/modules/comment-blocklist/application/utils/apply-blocklist-filter',
  () => ({
    applyBlocklistFilter: vi.fn((text: string) => text),
  }),
);

const JOINED = '01JOINEDUSER00000000000001';
const ACTOR = '01ACTORUSER000000000000001';
const OTHER = '01OTHERUSER000000000000001';
const COMMENT_ID = '01WELCOMECOMMENT0000000001';

function makeComment(over: Partial<WelcomeComment> = {}): WelcomeComment {
  return {
    id: COMMENT_ID,
    joinedUserId: JOINED,
    parentId: null,
    userId: ACTOR,
    username: 'penyapa',
    displayName: 'Penyapa',
    avatarUrl: null,
    userRole: 'contributor',
    sponsorTier: null,
    displayedRoleBadge: null,
    authorDeletedAt: null,
    body: 'Selamat datang di SambasKu',
    stickerId: null,
    status: 'published',
    isEdited: false,
    createdAt: new Date('2026-12-15T10:00:00Z'),
    updatedAt: null,
    ...over,
  };
}

function makeRepo(
  over: Partial<WelcomeCommentRepository> = {},
): WelcomeCommentRepository {
  return {
    createComment: vi.fn(async () => makeComment()),
    findCommentById: vi.fn(async () => makeComment()),
    listComments: vi.fn(async () => ({
      items: [makeComment()],
      nextCursor: null,
      hasMore: false,
    })),
    updateCommentWithRevision: vi.fn(),
    markCommentDeletedByAuthor: vi.fn(),
    takedownComment: vi.fn(),
    listCommentRevisions: vi.fn(async () => []),
    listDistinctCommenterUserIds: vi.fn(async () => []),
    joinedUserExists: vi.fn(async () => true),
    countPublishedByJoinedUser: vi.fn(async () => 0),
    ...over,
  };
}

function makeUserRepo() {
  return {
    findByUsername: vi.fn(async () => ({
      id: JOINED,
      username: 'wargabaru',
      displayName: 'Warga Baru',
      deletedAt: null,
    })),
    findById: vi.fn(async (id: string) => {
      if (id === ACTOR) {
        return {
          id: ACTOR,
          username: 'penyapa',
          displayName: 'Penyapa',
        };
      }
      return {
        id,
        username: 'user',
        displayName: 'User',
      };
    }),
  };
}

describe('ListWelcomeCommentsUseCase', () => {
  it('list published untuk joined user', async () => {
    const repo = makeRepo();
    const uc = new ListWelcomeCommentsUseCase(repo);
    const result = await uc.execute(JOINED, undefined, 20);
    expect(repo.listComments).toHaveBeenCalledWith(JOINED, {
      status: 'published',
      cursor: undefined,
      limit: 20,
      viewerId: undefined,
    });
    expect(result.items).toHaveLength(1);
  });
});

describe('CreateWelcomeCommentUseCase', () => {
  it('404 bila username tidak ada', async () => {
    const repo = makeRepo();
    const userRepo = {
      findByUsername: vi.fn(async () => null),
      findById: vi.fn(),
    };
    const uc = new CreateWelcomeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) } as never,
      userRepo as never,
    );
    await expect(
      uc.execute({
        joinedUsername: 'hilang',
        userId: ACTOR,
        body: 'Halo',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('buat sapaan + emit welcome_comment_created', async () => {
    const repo = makeRepo();
    const activity = { safe: vi.fn(async () => undefined) };
    const uc = new CreateWelcomeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) } as never,
      makeUserRepo() as never,
      undefined,
      activity as never,
    );
    const out = await uc.execute({
      joinedUsername: 'wargabaru',
      userId: ACTOR,
      body: 'Selamat datang di SambasKu',
    });
    expect(out.id).toBe(COMMENT_ID);
    expect(repo.createComment).toHaveBeenCalled();
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'welcome_comment_created',
        actorId: ACTOR,
        targetId: COMMENT_ID,
      }),
    );
  });

  it('inbox ke owner selalu; push + touch saat cooldown boleh', async () => {
    const repo = makeRepo({
      listDistinctCommenterUserIds: vi.fn(async () => [ACTOR, OTHER]),
    });
    const inbox = { execute: vi.fn(async () => undefined) };
    const notifyUser = { execute: vi.fn(async () => undefined) };
    const pushCooldown = {
      maySend: vi.fn(async () => true),
      touchAfterSend: vi.fn(async () => undefined),
    };
    const uc = new CreateWelcomeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) } as never,
      makeUserRepo() as never,
      undefined,
      { safe: vi.fn(async () => undefined) } as never,
      undefined,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      joinedUsername: 'wargabaru',
      userId: ACTOR,
      body: 'Selamat datang',
    });

    const inboxIds = (
      inbox.execute.mock.calls as unknown as Array<[userId: { userId: string }]>
    )
      .map((c) => c[0].userId)
      .sort();
    expect(inboxIds).toEqual([JOINED, OTHER].sort());
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'welcome_comment',
        targetKind: 'welcome',
        targetId: 'wargabaru',
        actionKind: 'welcome',
        actionValue: 'wargabaru',
        title: 'Sapaan baru',
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledTimes(2);
    expect(pushCooldown.touchAfterSend).toHaveBeenCalledTimes(2);
  });

  it('cooldown aktif → inbox tetap, push di-skip', async () => {
    const repo = makeRepo({
      listDistinctCommenterUserIds: vi.fn(async () => []),
    });
    const inbox = { execute: vi.fn(async () => undefined) };
    const notifyUser = { execute: vi.fn(async () => undefined) };
    const pushCooldown = {
      maySend: vi.fn(async () => false),
      touchAfterSend: vi.fn(async () => undefined),
    };
    const uc = new CreateWelcomeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) } as never,
      makeUserRepo() as never,
      undefined,
      { safe: vi.fn(async () => undefined) } as never,
      undefined,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      joinedUsername: 'wargabaru',
      userId: ACTOR,
      body: 'Halo lagi',
    });

    expect(inbox.execute).toHaveBeenCalledTimes(1);
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: JOINED, type: 'welcome_comment' }),
    );
    expect(notifyUser.execute).not.toHaveBeenCalled();
    expect(pushCooldown.touchAfterSend).not.toHaveBeenCalled();
  });
});
