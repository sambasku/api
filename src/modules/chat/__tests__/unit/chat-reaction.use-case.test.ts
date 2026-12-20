import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));

import { NotFoundError, ValidationError } from '@/shared/errors/app-error';
import {
  DeleteChatReactionUseCase,
  PutChatReactionUseCase,
} from '../../application/use-cases/chat-reaction.use-cases';
import type { ChatRepository } from '../../domain/repositories/chat.repository';
import type { ChatReactionRepository } from '../../domain/repositories/chat-reaction.repository';

const textMsg = {
  id: '01CHATMSG000000000000001',
  channel: 'public',
  userId: '01AUTHOR0000000000000001',
  username: 'author',
  displayName: 'Author',
  avatarUrl: null,
  isVerifier: false,
  isSponsor: false,
  sponsorTier: null,
  displayedRoleBadge: null,
  kind: 'text' as const,
  body: 'hai',
  stickerId: null,
  audioUrl: null,
  audioPath: null,
  audioSha: null,
  durationMs: null,
  replyToId: null,
  replySnippet: null,
  replyUsername: null,
  editedAt: null,
  deletedAt: null,
  deletedBy: null,
  createdAt: new Date('2026-12-13T00:00:00.000Z'),
  updatedAt: null,
};

describe('Chat reaction use cases', () => {
  it('put reaction 404 bila pesan hilang / tombstone', async () => {
    const chatRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } satisfies Pick<ChatRepository, 'findById'>;
    const reactions = {
      upsert: vi.fn(),
      getSummary: vi.fn(),
    } as unknown as ChatReactionRepository;
    const mirror = { patchReactionSummary: vi.fn() };
    const uc = new PutChatReactionUseCase(
      chatRepo as never,
      reactions,
      mirror,
    );
    await expect(
      uc.execute({
        messageId: '01CHATMSG000000000000001',
        userId: '01VIEWER00000000000001',
        kind: 'love',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('put reaction menolak pesan system', async () => {
    const chatRepo = {
      findById: vi.fn().mockResolvedValue({ ...textMsg, kind: 'system' }),
    } satisfies Pick<ChatRepository, 'findById'>;
    const reactions = {
      upsert: vi.fn(),
      getSummary: vi.fn(),
    } as unknown as ChatReactionRepository;
    const mirror = { patchReactionSummary: vi.fn() };
    const uc = new PutChatReactionUseCase(
      chatRepo as never,
      reactions,
      mirror,
    );
    await expect(
      uc.execute({
        messageId: textMsg.id,
        userId: '01VIEWER00000000000001',
        kind: 'love',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('put same-kind tidak mirror / activity ulang', async () => {
    const chatRepo = {
      findById: vi.fn().mockResolvedValue(textMsg),
    } satisfies Pick<ChatRepository, 'findById'>;
    const reactions: ChatReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: { love: 1 },
        total: 1,
        myKind: 'love',
      }),
      getSummariesMany: vi.fn(),
      upsert: vi.fn().mockResolvedValue({ inserted: false, previousKind: 'love' }),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const mirror = { patchReactionSummary: vi.fn().mockResolvedValue(undefined) };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutChatReactionUseCase(
      chatRepo as never,
      reactions,
      mirror,
      activity as never,
    );
    await uc.execute({
      messageId: textMsg.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(activity.safe).not.toHaveBeenCalled();
    expect(mirror.patchReactionSummary).not.toHaveBeenCalled();
  });

  it('put reaction mencatat activity + mirror summary', async () => {
    const chatRepo = {
      findById: vi.fn().mockResolvedValue(textMsg),
    } satisfies Pick<ChatRepository, 'findById'>;
    const reactions: ChatReactionRepository = {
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
    const mirror = { patchReactionSummary: vi.fn().mockResolvedValue(undefined) };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutChatReactionUseCase(
      chatRepo as never,
      reactions,
      mirror,
      activity as never,
    );
    await uc.execute({
      messageId: textMsg.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'chat_reacted',
        hidden: false,
        targetId: textMsg.id,
      }),
    );
    expect(mirror.patchReactionSummary).toHaveBeenCalledWith(
      textMsg.id,
      expect.objectContaining({ total: 1 }),
    );
  });

  it('delete reaction hide activity + mirror', async () => {
    const chatRepo = {
      findById: vi.fn().mockResolvedValue(textMsg),
    } satisfies Pick<ChatRepository, 'findById'>;
    const reactions: ChatReactionRepository = {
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
    const mirror = { patchReactionSummary: vi.fn().mockResolvedValue(undefined) };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new DeleteChatReactionUseCase(
      chatRepo as never,
      reactions,
      mirror,
      activity as never,
    );
    await uc.execute({
      messageId: textMsg.id,
      userId: '01VIEWER00000000000001',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'chat_reacted',
        hidden: true,
      }),
    );
    expect(mirror.patchReactionSummary).toHaveBeenCalled();
  });
});
