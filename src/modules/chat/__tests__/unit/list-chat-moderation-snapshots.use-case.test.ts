import { describe, expect, it, vi } from 'vitest';
import { ListChatModerationSnapshotsUseCase } from '../../application/use-cases/list-chat-moderation-snapshots.use-case';
import type { ChatRepository } from '../../domain/repositories/chat.repository';

const ADMIN = '01ADMINCHAT0000000000000001';

function makeRepo(listModerationSnapshots: ChatRepository['listModerationSnapshots']) {
  // Hanya method yang dipakai use case ini yang diisi.
  return { listModerationSnapshots } as unknown as ChatRepository;
}

describe('ListChatModerationSnapshotsUseCase', () => {
  it('meneruskan limit & cursor ke repo dan mencatat audit per halaman', async () => {
    const listModerationSnapshots = vi.fn(async () => ({ items: [], hasMore: false }));
    const audit = {
      record: vi.fn(async () => undefined),
      recordMany: vi.fn(async () => undefined),
      list: vi.fn(),
    };
    const uc = new ListChatModerationSnapshotsUseCase(makeRepo(listModerationSnapshots), audit);

    await uc.execute({ actorId: ADMIN, limit: 10, beforeId: '01CURSOR0000000000000000001', requestId: 'req-2' });

    expect(listModerationSnapshots).toHaveBeenCalledWith({
      limit: 10,
      beforeId: '01CURSOR0000000000000000001',
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ADMIN,
        action: 'chat.moderation_snapshot.list',
        entityType: 'chat_message',
        newData: { before_id: '01CURSOR0000000000000000001', count: 0 },
        requestId: 'req-2',
      }),
    );
  });

  it('limit default 20 bila tidak diisi', async () => {
    const listModerationSnapshots = vi.fn(async () => ({ items: [], hasMore: false }));
    const audit = {
      record: vi.fn(async () => undefined),
      recordMany: vi.fn(async () => undefined),
      list: vi.fn(),
    };
    const uc = new ListChatModerationSnapshotsUseCase(makeRepo(listModerationSnapshots), audit);

    await uc.execute({ actorId: ADMIN });

    expect(listModerationSnapshots).toHaveBeenCalledWith({ limit: 20, beforeId: undefined });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ newData: { before_id: null, count: 0 }, requestId: null }),
    );
  });

  it('mengembalikan halaman apa adanya dan menghitung count dari items', async () => {
    const page = {
      items: [{ snapshotId: '01SNAP0000000000000000002' }, { snapshotId: '01SNAP0000000000000000001' }],
      hasMore: true,
    } as unknown as Awaited<ReturnType<ChatRepository['listModerationSnapshots']>>;
    const audit = {
      record: vi.fn(async () => undefined),
      recordMany: vi.fn(async () => undefined),
      list: vi.fn(),
    };
    const uc = new ListChatModerationSnapshotsUseCase(
      makeRepo(vi.fn(async () => page)),
      audit,
    );

    await expect(uc.execute({ actorId: ADMIN, limit: 2 })).resolves.toEqual(page);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ newData: { before_id: null, count: 2 } }),
    );
  });
});
