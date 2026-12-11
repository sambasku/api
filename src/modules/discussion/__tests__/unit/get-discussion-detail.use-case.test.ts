import { describe, it, expect, vi } from 'vitest';
import { NotFoundError } from '@/shared/errors/app-error';
import { GetDiscussionDetailUseCase } from '../../application/use-cases/get-discussion-detail.use-case';
import type { DiscussionRepository } from '../../domain/repositories/discussion.repository';
import type {
  Discussion,
  DiscussionReply,
} from '../../domain/entities/discussion.entity';
import type { VoteRepository } from '@/modules/vote/domain/repositories/vote.repository';

const HELP_ID = '01JDHELPTRANSL0000000000000';
const USER = '01JDUSERKONTRIB0000000000A';
const R1 = '01JDREPLY000000000000000001';
const R2 = '01JDREPLY000000000000000002';
const R3 = '01JDREPLY000000000000000003';

function makeHelp(overrides: Partial<Discussion> = {}): Discussion {
  return {
    id: HELP_ID,
    userId: USER,
    username: 'peminta',
    displayName: 'peminta',
    avatarUrl: null,
    userRole: null,
    body: 'Apa arti ini?',
    bodyOriginal: null,
    linkUrl: null,
    images: [],
    audio: null,
    status: 'published',
    rejectionNote: null,
    reviewedBy: null,
    reviewedAt: null,
    pinnedReplyId: null,
    lastReplyAt: null,
    publishedReplyCount: 0,
    createdAt: new Date('2026-09-24T00:00:00Z'),
    updatedAt: null,
    ...overrides,
  };
}

function makeReply(
  id: string,
  overrides: Partial<DiscussionReply> = {},
): DiscussionReply {
  return {
    id,
    discussionId: HELP_ID,
    userId: USER,
    username: 'penjawab',
    displayName: 'penjawab',
    avatarUrl: null,
    userRole: 'contributor',
    body: `balasan ${id.slice(-1)}`,
    bodyOriginal: null,
    stickerId: null,
    audio: null,
    status: 'published',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date('2026-09-24T01:00:00Z'),
    updatedAt: null,
    ...overrides,
  };
}

function makeRepo(overrides: Partial<DiscussionRepository> = {}) {
  return {
    create: vi.fn(),
    findById: vi.fn().mockResolvedValue(makeHelp()),
    list: vi.fn(),
    updateStatus: vi.fn(),
    setPinnedReply: vi.fn(),
    createReply: vi.fn(),
    findReplyById: vi.fn(),
    listReplies: vi.fn().mockResolvedValue([]),
    markReplyDeletedByAuthor: vi.fn(),
    markDiscussionDeletedByAuthor: vi.fn(),
    updateDiscussionBodyWithRevision: vi.fn(),
    listDiscussionRevisions: vi.fn().mockResolvedValue([]),
    takedownReply: vi.fn(),
    listDistinctReplierUserIds: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as unknown as DiscussionRepository;
}

function makeVoteRepo(counts = new Map<string, { upvotes: number; downvotes: number }>()) {
  return {
    targetExists: vi.fn(),
    toggle: vi.fn(),
    countMany: vi.fn().mockResolvedValue(counts),
    findUserVotes: vi.fn(),
  } as unknown as VoteRepository;
}

describe('GetDiscussionDetailUseCase', () => {
  it('published → replies di-enrich upvotes/downvotes + diurutkan created_at naik', async () => {
    const sameTimeLowId = makeReply(R1, {
      body: 'seri-awal',
      createdAt: new Date('2026-09-24T01:00:00Z'),
    });
    const oldestHighScore = makeReply(R2, {
      body: 'paling-lama',
      createdAt: new Date('2026-09-24T00:30:00Z'),
    });
    const pinnedLater = makeReply(R3, {
      body: 'pinned',
      createdAt: new Date('2026-09-24T01:00:00Z'),
    });

    const counts = new Map([
      [`discussion_reply:${R1}`, { upvotes: 1, downvotes: 0 }],
      [`discussion_reply:${R2}`, { upvotes: 5, downvotes: 0 }],
      [`discussion_reply:${R3}`, { upvotes: 0, downvotes: 0 }],
    ]);

    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makeHelp({ pinnedReplyId: R3 })),
      listReplies: vi.fn().mockResolvedValue([sameTimeLowId, oldestHighScore, pinnedLater]),
    });
    const voteRepo = makeVoteRepo(counts);
    const uc = new GetDiscussionDetailUseCase(repo, voteRepo);

    const result = await uc.execute({ id: HELP_ID });

    expect(voteRepo.countMany).toHaveBeenCalledWith([
      { entityType: 'discussion', entityId: HELP_ID },
      { entityType: 'discussion_reply', entityId: R1 },
      { entityType: 'discussion_reply', entityId: R2 },
      { entityType: 'discussion_reply', entityId: R3 },
    ]);
    expect(result.replies.map((r) => r.id)).toEqual([R2, R1, R3]);
    expect(result.replies[0]).toMatchObject({ id: R2, upvotes: 5, downvotes: 0 });
    expect(result.replies[1]).toMatchObject({ id: R1, upvotes: 1, downvotes: 0 });
    expect(result.replies[2]).toMatchObject({ id: R3, upvotes: 0, downvotes: 0 });
    expect(result.discussion.upvotes).toBe(0);
  });

  it('pending non-owner → DISCUSSION_NOT_FOUND', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makeHelp({ status: 'pending_review' })),
    });
    const uc = new GetDiscussionDetailUseCase(repo, makeVoteRepo());
    await expect(uc.execute({ id: HELP_ID, viewerUserId: 'other' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('pending owner → replies tetap dibaca (#202 re-queue setelah tayang)', async () => {
    const repo = makeRepo({
      findById: vi
        .fn()
        .mockResolvedValue(makeHelp({ status: 'pending_review', userId: USER })),
      listReplies: vi.fn().mockResolvedValue([makeReply(R1)]),
    });
    const voteRepo = makeVoteRepo();
    const uc = new GetDiscussionDetailUseCase(repo, voteRepo);

    const result = await uc.execute({ id: HELP_ID, viewerUserId: USER });
    expect(result.replies).toHaveLength(1);
    expect(voteRepo.countMany).toHaveBeenCalledWith([
      { entityType: 'discussion', entityId: HELP_ID },
      { entityType: 'discussion_reply', entityId: R1 },
    ]);
  });

  it('viewer blocked author → DISCUSSION_NOT_FOUND', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makeHelp({ userId: USER })),
    });
    const blocks = { isBlocked: vi.fn().mockResolvedValue(true) };
    const uc = new GetDiscussionDetailUseCase(repo, makeVoteRepo(), blocks);
    await expect(
      uc.execute({ id: HELP_ID, viewerUserId: 'viewer-1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(blocks.isBlocked).toHaveBeenCalledWith('viewer-1', USER);
  });
});
