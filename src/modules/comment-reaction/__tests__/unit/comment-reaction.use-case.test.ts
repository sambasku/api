import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));

import { NotFoundError } from '@/shared/errors/app-error';
import {
  DeleteCommentReactionUseCase,
  GetCommentReactionSummaryUseCase,
  PutCommentReactionUseCase,
} from '../../application/use-cases/comment-reaction.use-cases';
import type { CommentReactionTargetResolver } from '../../application/resolve-comment-reaction-target';
import type { CommentReactionRepository } from '../../domain/repositories/comment-reaction.repository';

const published = {
  ownerId: '01AUTHOR0000000000000001',
  parentId: '01WORD000000000000000001',
  actionKind: 'word',
};

describe('Comment reaction use cases', () => {
  it('get summary 404 bila komentar tidak published', async () => {
    const resolver = {
      execute: vi.fn().mockRejectedValue(
        new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan'),
      ),
    } satisfies Pick<CommentReactionTargetResolver, 'execute'>;
    const reactions: CommentReactionRepository = {
      getSummary: vi.fn(),
      getSummariesMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const uc = new GetCommentReactionSummaryUseCase(
      resolver as never,
      reactions,
    );
    await expect(
      uc.execute({
        target: { targetType: 'comment', targetId: '01COMMENT000000000000001' },
        viewerUserId: '01VIEWER00000000000001',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('put reaction mencatat activity saat insert baru', async () => {
    const resolver = {
      execute: vi.fn().mockResolvedValue(published),
    } satisfies Pick<CommentReactionTargetResolver, 'execute'>;
    const reactions: CommentReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: { love: 1 },
        total: 1,
        myKind: 'love',
      }),
      getSummariesMany: vi.fn(),
      upsert: vi.fn().mockResolvedValue({ inserted: true, previousKind: null }),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutCommentReactionUseCase(
      resolver as never,
      reactions,
      activity as never,
    );
    await uc.execute({
      target: { targetType: 'comment', targetId: '01COMMENT000000000000001' },
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'comment_reacted',
        hidden: false,
        targetId: '01COMMENT000000000000001',
      }),
    );
  });

  it('put reaction: inbox + push ke owner; skip self', async () => {
    const resolver = {
      execute: vi.fn().mockResolvedValue(published),
    } satisfies Pick<CommentReactionTargetResolver, 'execute'>;
    const reactions: CommentReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: { love: 1 },
        total: 1,
        myKind: 'love',
      }),
      getSummariesMany: vi.fn(),
      upsert: vi.fn().mockResolvedValue({ inserted: true, previousKind: null }),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const userRepo = {
      findById: vi.fn().mockResolvedValue({
        displayName: 'Budi',
        username: 'budi',
      }),
    };
    const uc = new PutCommentReactionUseCase(
      resolver as never,
      reactions,
      undefined,
      undefined,
      {
        inbox: inbox as never,
        notifyUser: notifyUser as never,
        userRepo: userRepo as never,
      },
    );
    await uc.execute({
      target: { targetType: 'comment', targetId: '01COMMENT000000000000001' },
      userId: published.ownerId,
      kind: 'love',
    });
    expect(inbox.execute).not.toHaveBeenCalled();
    expect(notifyUser.execute).not.toHaveBeenCalled();

    await uc.execute({
      target: { targetType: 'comment', targetId: '01COMMENT000000000000001' },
      userId: '01VIEWER00000000000001',
      kind: 'haha',
    });
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'comment_react',
        userId: published.ownerId,
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalled();
  });

  it('delete reaction hide activity', async () => {
    const resolver = {
      execute: vi.fn().mockResolvedValue(published),
    } satisfies Pick<CommentReactionTargetResolver, 'execute'>;
    const reactions: CommentReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: {},
        total: 0,
        myKind: null,
      }),
      getSummariesMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn().mockResolvedValue(true),
      listReactors: vi.fn(),
    };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new DeleteCommentReactionUseCase(
      resolver as never,
      reactions,
      activity as never,
    );
    await uc.execute({
      target: { targetType: 'comment', targetId: '01COMMENT000000000000001' },
      userId: '01VIEWER00000000000001',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'comment_reacted',
        hidden: true,
      }),
    );
  });
});
