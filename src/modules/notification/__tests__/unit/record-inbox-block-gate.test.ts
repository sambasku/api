import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RecordInboxNotificationUseCase } from '../../application/use-cases/record-inbox-notification.use-case';
import type { NotificationRepository } from '../../domain/repositories/notification.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';

const RECIPIENT = '01JDRECIP00000000000000001';
const ACTOR = '01JDACTOR000000000000000001';

describe('RecordInboxNotificationUseCase block gate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('skip create bila penerima memblokir actor', async () => {
    const notificationRepo = {
      create: vi.fn().mockResolvedValue(undefined),
    } as unknown as NotificationRepository;
    const userBlocks = {
      isBlocked: vi.fn().mockResolvedValue(true),
    } as unknown as UserBlockRepository;

    await new RecordInboxNotificationUseCase(notificationRepo, userBlocks).execute({
      userId: RECIPIENT,
      type: 'word_comment_mention',
      targetKind: 'word',
      targetId: '01JDWORD0000000000000000001',
      actorId: ACTOR,
    });

    expect(userBlocks.isBlocked).toHaveBeenCalledWith(RECIPIENT, ACTOR);
    expect(notificationRepo.create).not.toHaveBeenCalled();
  });

  it('create biasa bila tidak diblokir', async () => {
    const notificationRepo = {
      create: vi.fn().mockResolvedValue(undefined),
    } as unknown as NotificationRepository;
    const userBlocks = {
      isBlocked: vi.fn().mockResolvedValue(false),
    } as unknown as UserBlockRepository;

    await new RecordInboxNotificationUseCase(notificationRepo, userBlocks).execute({
      userId: RECIPIENT,
      type: 'word_comment_mention',
      targetKind: 'word',
      targetId: '01JDWORD0000000000000000001',
      actorId: ACTOR,
    });

    expect(notificationRepo.create).toHaveBeenCalled();
  });
});
