import { describe, expect, it, vi } from 'vitest';
import { SearchChatMessagesUseCase } from '../../application/use-cases/chat.use-cases';
import { encodeChatSearchCursor } from '../../application/utils/chat-search-helpers';
import type { ChatRepository } from '../../domain/repositories/chat.repository';

function makeRepo(search: ChatRepository['search']) {
  return { search } as unknown as ChatRepository;
}

describe('SearchChatMessagesUseCase', () => {
  it('meneruskan q/limit/cursor ke repo dan mengisi next_cursor', async () => {
    const at = new Date('2026-03-17T10:00:00.000Z');
    const id = '01CHATSEARCH000000000000002';
    const search = vi.fn(async () => ({
      items: [
        {
          id,
          createdAt: at,
          bodySnippet: 'halo',
          userId: 'u1',
          username: 'a',
          displayName: 'A',
          avatarUrl: null,
        },
      ],
      hasMore: true,
    }));
    const uc = new SearchChatMessagesUseCase(makeRepo(search));
    const out = await uc.execute({ q: 'halo', limit: 10, viewerId: null });
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'halo',
        limit: 10,
        channel: 'public',
        beforeCreatedAt: undefined,
        beforeId: undefined,
      }),
    );
    expect(out.nextCursor).toBe(encodeChatSearchCursor(at, id));
    expect(out.hasMore).toBe(true);
  });

  it('cursor invalid → ValidationError', async () => {
    const uc = new SearchChatMessagesUseCase(makeRepo(vi.fn()));
    await expect(
      uc.execute({ q: 'ab', cursor: '!!!' }),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR' });
  });

  it('q terlalu pendek → ValidationError', async () => {
    const uc = new SearchChatMessagesUseCase(makeRepo(vi.fn()));
    await expect(uc.execute({ q: 'a' })).rejects.toMatchObject({
      errorCode: 'VALIDATION_ERROR',
    });
  });
});

