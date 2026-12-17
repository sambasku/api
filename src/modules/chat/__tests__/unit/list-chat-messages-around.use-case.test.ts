import { describe, expect, it, vi } from 'vitest';
import { ListChatMessagesUseCase } from '../../application/use-cases/chat.use-cases';
import type { ChatRepository } from '../../domain/repositories/chat.repository';

function makeRepo(
  partial: Partial<Pick<ChatRepository, 'list' | 'listAround'>>,
) {
  return {
    list: partial.list ?? vi.fn(),
    listAround: partial.listAround ?? vi.fn(),
  } as unknown as ChatRepository;
}

describe('ListChatMessagesUseCase around_id', () => {
  it('around_id memanggil listAround', async () => {
    const page = {
      items: [],
      hasMore: false,
      hasMoreNewer: true,
    };
    const listAround = vi.fn(async () => page);
    const uc = new ListChatMessagesUseCase(makeRepo({ listAround }));
    await expect(
      uc.execute({ aroundId: '01AROUND0000000000000000001', limit: 40 }),
    ).resolves.toEqual(page);
    expect(listAround).toHaveBeenCalledWith(
      expect.objectContaining({
        aroundId: '01AROUND0000000000000000001',
        limit: 40,
        channel: 'public',
      }),
    );
  });

  it('around_id tidak ketemu → NotFoundError', async () => {
    const uc = new ListChatMessagesUseCase(
      makeRepo({ listAround: vi.fn(async () => null) }),
    );
    await expect(
      uc.execute({ aroundId: '01AROUND0000000000000000001' }),
    ).rejects.toMatchObject({ errorCode: 'CHAT_MESSAGE_NOT_FOUND' });
  });

  it('around_id + before_* → ValidationError', async () => {
    const uc = new ListChatMessagesUseCase(makeRepo({}));
    await expect(
      uc.execute({
        aroundId: '01AROUND0000000000000000001',
        beforeCreatedAt: new Date(),
        beforeId: '01BEFORE0000000000000000001',
      }),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR' });
  });
});

