import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));
import { NotFoundError } from '@/shared/errors/app-error';
import {
  GetPantunReactionSummaryUseCase,
  PutPantunReactionUseCase,
} from '../../application/use-cases/pantun-reaction.use-cases';
import type { PantunReactionRepository } from '../../domain/repositories/pantun-reaction.repository';
import type { PantunRepository } from '../../domain/repositories/pantun.repository';

const publishedPantun = {
  id: '01PANTUN00000000000000001',
  userId: '01AUTHOR0000000000000001',
  status: 'published' as const,
};

describe('Pantun reaction use cases', () => {
  it('get summary 404 untuk pantun non-published', async () => {
    const pantunRepo = {
      findById: vi.fn().mockResolvedValue({
        ...publishedPantun,
        status: 'taken_down',
      }),
      findReplyById: vi.fn(),
    } satisfies Pick<PantunRepository, 'findById' | 'findReplyById'>;
    const reactions: PantunReactionRepository = {
      getSummary: vi.fn(),
      getSummariesMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const uc = new GetPantunReactionSummaryUseCase(
      pantunRepo as never,
      reactions,
    );
    await expect(
      uc.execute({
        target: { targetType: 'pantun', targetId: publishedPantun.id },
        viewerUserId: '01VIEWER00000000000001',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('put reaction mencatat activity saat insert baru', async () => {
    const pantunRepo = {
      findById: vi.fn().mockResolvedValue(publishedPantun),
      findReplyById: vi.fn(),
    } satisfies Pick<PantunRepository, 'findById' | 'findReplyById'>;
    const reactions: PantunReactionRepository = {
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
    const uc = new PutPantunReactionUseCase(
      pantunRepo as never,
      reactions,
      activity as never,
    );
    await uc.execute({
      target: { targetType: 'pantun', targetId: publishedPantun.id },
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'pantun_reacted',
        hidden: false,
        targetId: publishedPantun.id,
      }),
    );
  });

  it('put reaction: inbox + push ke owner; skip self', async () => {
    const pantunRepo = {
      findById: vi.fn().mockResolvedValue(publishedPantun),
      findReplyById: vi.fn(),
    } satisfies Pick<PantunRepository, 'findById' | 'findReplyById'>;
    const reactions: PantunReactionRepository = {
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
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(true),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };
    const userRepo = {
      findById: vi.fn().mockResolvedValue({
        displayName: 'Budi',
        username: 'budi',
      }),
    };
    const uc = new PutPantunReactionUseCase(
      pantunRepo as never,
      reactions,
      undefined,
      undefined,
      {
        inbox: inbox as never,
        notifyUser: notifyUser as never,
        userRepo: userRepo as never,
        pushCooldown,
      },
    );
    await uc.execute({
      target: { targetType: 'pantun', targetId: publishedPantun.id },
      userId: '01VIEWER00000000000001',
      kind: 'haha',
    });
    expect(inbox.execute).toHaveBeenCalled();
    expect(notifyUser.execute).toHaveBeenCalled();
    expect(pushCooldown.touchAfterSend).toHaveBeenCalledWith(
      publishedPantun.userId,
    );

    inbox.execute.mockClear();
    notifyUser.execute.mockClear();
    await uc.execute({
      target: { targetType: 'pantun', targetId: publishedPantun.id },
      userId: publishedPantun.userId,
      kind: 'love',
    });
    expect(inbox.execute).not.toHaveBeenCalled();
    expect(notifyUser.execute).not.toHaveBeenCalled();
  });
});
