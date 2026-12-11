import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));
import { NotFoundError } from '@/shared/errors/app-error';
import {
  GetJinyeReactionSummaryUseCase,
  PutJinyeReactionUseCase,
} from '../../application/use-cases/jinye-reaction.use-cases';
import type { JinyeReactionRepository } from '../../domain/repositories/jinye-reaction.repository';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

const publishedJinye = {
  id: '01JINYE000000000000000001',
  userId: '01AUTHOR0000000000000001',
  status: 'published' as const,
};

describe('Jinye reaction use cases', () => {
  it('get summary 404 untuk Jinye non-published ke publik', async () => {
    const jinyeRepo = {
      findById: vi.fn().mockResolvedValue({
        ...publishedJinye,
        status: 'archived',
      }),
    } satisfies Pick<JinyeRepository, 'findById'>;
    const reactions: JinyeReactionRepository = {
      getSummary: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const uc = new GetJinyeReactionSummaryUseCase(jinyeRepo, reactions);
    await expect(
      uc.execute({ jinyeId: publishedJinye.id, viewerUserId: '01VIEWER00000000000001' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('put reaction mencatat activity saat insert baru', async () => {
    const jinyeRepo = {
      findById: vi.fn().mockResolvedValue(publishedJinye),
    } satisfies Pick<JinyeRepository, 'findById'>;
    const reactions: JinyeReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: { love: 1 },
        total: 1,
        myKind: 'love',
      }),
      upsert: vi.fn().mockResolvedValue({ inserted: true, previousKind: null }),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      activity as never,
    );
    await uc.execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'jinye_reacted',
        hidden: false,
        targetId: publishedJinye.id,
      }),
    );
  });
});