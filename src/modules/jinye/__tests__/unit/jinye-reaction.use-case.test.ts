import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));
import { NotFoundError } from '@/shared/errors/app-error';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import {
  DeleteJinyeReactionUseCase,
  GetJinyeReactionSummaryUseCase,
  ListJinyeReactorsUseCase,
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

  it('put reaction: inbox + push ke owner; skip self', async () => {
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
    const uc = new PutJinyeReactionUseCase(
      jinyeRepo,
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
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: publishedJinye.userId,
        type: 'jinye_react',
        targetId: publishedJinye.id,
        actionKind: 'jinye',
        title: 'Reaksi baru di Jimu',
        body: 'Budi bereaksi suka pada Jimu',
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: publishedJinye.userId,
        title: 'Reaksi baru di Jimu',
        body: 'Budi bereaksi suka pada Jimu',
        data: expect.objectContaining({ type: 'jinye_react' }),
      }),
    );
    expect(pushCooldown.touchAfterSend).toHaveBeenCalledWith(publishedJinye.userId);

    // Self-react: tidak notif
    inbox.execute.mockClear();
    notifyUser.execute.mockClear();
    await uc.execute({
      jinyeId: publishedJinye.id,
      userId: publishedJinye.userId,
      kind: 'haha',
    });
    expect(inbox.execute).not.toHaveBeenCalled();
    expect(notifyUser.execute).not.toHaveBeenCalled();
  });

  it('put reaction: push di-skip saat cooldown aktif; inbox tetap', async () => {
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
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(false),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new PutJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      undefined,
      undefined,
      {
        inbox: inbox as never,
        notifyUser: notifyUser as never,
        pushCooldown,
      },
    );
    await uc.execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'wow',
    });
    expect(inbox.execute).toHaveBeenCalled();
    expect(notifyUser.execute).not.toHaveBeenCalled();
    expect(pushCooldown.touchAfterSend).not.toHaveBeenCalled();
  });

  it('requirePublished: 404 bila hilang; owner/admin boleh lihat non-published', async () => {
    const missing = {
      findById: vi.fn().mockResolvedValue(null),
    } satisfies Pick<JinyeRepository, 'findById'>;
    const reactions: JinyeReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: {},
        total: 0,
        myKind: null,
      }),
      upsert: vi.fn(),
      delete: vi.fn(),
      listReactors: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    };
    await expect(
      new GetJinyeReactionSummaryUseCase(missing, reactions).execute({
        jinyeId: publishedJinye.id,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const archived = {
      findById: vi.fn().mockResolvedValue({
        ...publishedJinye,
        status: 'archived',
      }),
    } satisfies Pick<JinyeRepository, 'findById'>;
    await expect(
      new GetJinyeReactionSummaryUseCase(archived, reactions).execute({
        jinyeId: publishedJinye.id,
        viewerUserId: publishedJinye.userId,
      }),
    ).resolves.toMatchObject({ total: 0 });
    await expect(
      new GetJinyeReactionSummaryUseCase(archived, reactions).execute({
        jinyeId: publishedJinye.id,
        viewerIsAdmin: true,
      }),
    ).resolves.toMatchObject({ total: 0 });
  });

  it('put: blokir, ganti jenis, jenis sama, owner sistem, nama fallback, catch', async () => {
    const jinyeRepo = {
      findById: vi.fn().mockResolvedValue(publishedJinye),
    } satisfies Pick<JinyeRepository, 'findById'>;
    const summary = {
      countsByKind: { love: 1 },
      total: 1,
      myKind: 'love' as const,
    };
    const reactions: JinyeReactionRepository = {
      getSummary: vi.fn().mockResolvedValue(summary),
      upsert: vi.fn().mockResolvedValue({ inserted: false, previousKind: 'love' }),
      delete: vi.fn(),
      listReactors: vi.fn(),
    };
    const userBlocks = { isBlockedEitherWay: vi.fn().mockResolvedValue(false) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      undefined,
      userBlocks,
      { inbox: inbox as never },
    );
    await uc.execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(userBlocks.isBlockedEitherWay).toHaveBeenCalled();
    expect(inbox.execute).not.toHaveBeenCalled();

    reactions.upsert = vi
      .fn()
      .mockResolvedValue({ inserted: false, previousKind: 'haha' });
    await uc.execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(inbox.execute).toHaveBeenCalled();

    const anonRepo = {
      findById: vi.fn().mockResolvedValue({
        ...publishedJinye,
        userId: ANONIM_USER_ID,
      }),
    } satisfies Pick<JinyeRepository, 'findById'>;
    reactions.upsert = vi
      .fn()
      .mockResolvedValue({ inserted: true, previousKind: null });
    inbox.execute.mockClear();
    await new PutJinyeReactionUseCase(anonRepo, reactions, undefined, undefined, {
      inbox: inbox as never,
    }).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(inbox.execute).not.toHaveBeenCalled();

    const csvRepo = {
      findById: vi.fn().mockResolvedValue({
        ...publishedJinye,
        userId: CSV_IMPORTER_USER_ID,
      }),
    } satisfies Pick<JinyeRepository, 'findById'>;
    await new PutJinyeReactionUseCase(csvRepo, reactions, undefined, undefined, {
      inbox: inbox as never,
    }).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'love',
    });
    expect(inbox.execute).not.toHaveBeenCalled();

    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    await new PutJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      undefined,
      undefined,
      {
        notifyUser: notifyUser as never,
        userRepo: {
          findById: vi.fn().mockResolvedValue({
            displayName: '  ',
            username: 'budi',
          }),
        } as never,
      },
    ).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'haha',
    });
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: 'budi bereaksi lucu pada Jimu',
      }),
    );

    notifyUser.execute.mockClear();
    await new PutJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      undefined,
      undefined,
      {
        notifyUser: notifyUser as never,
        userRepo: { findById: vi.fn().mockResolvedValue(null) } as never,
      },
    ).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
      kind: 'support',
    });
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: 'Seseorang bereaksi dukung pada Jimu',
      }),
    );

    const throwing = {
      execute: vi.fn().mockRejectedValue(new Error('inbox down')),
    };
    await expect(
      new PutJinyeReactionUseCase(jinyeRepo, reactions, undefined, undefined, {
        inbox: throwing as never,
      }).execute({
        jinyeId: publishedJinye.id,
        userId: '01VIEWER00000000000001',
        kind: 'wow',
      }),
    ).resolves.toMatchObject({ total: 1 });

    const throwingNotify = {
      execute: vi.fn().mockRejectedValue('push down'),
    };
    await expect(
      new PutJinyeReactionUseCase(jinyeRepo, reactions, undefined, undefined, {
        notifyUser: throwingNotify as never,
      }).execute({
        jinyeId: publishedJinye.id,
        userId: '01VIEWER00000000000001',
        kind: 'sad',
      }),
    ).resolves.toMatchObject({ total: 1 });
  });

  it('delete dan list reactors', async () => {
    const jinyeRepo = {
      findById: vi.fn().mockResolvedValue(publishedJinye),
    } satisfies Pick<JinyeRepository, 'findById'>;
    const reactions: JinyeReactionRepository = {
      getSummary: vi.fn().mockResolvedValue({
        countsByKind: {},
        total: 0,
        myKind: null,
      }),
      upsert: vi.fn(),
      delete: vi.fn().mockResolvedValue(true),
      listReactors: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    };
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    await new DeleteJinyeReactionUseCase(
      jinyeRepo,
      reactions,
      activity as never,
    ).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
    });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({ hidden: true }),
    );

    reactions.delete = vi.fn().mockResolvedValue(false);
    activity.safe.mockClear();
    await new DeleteJinyeReactionUseCase(jinyeRepo, reactions).execute({
      jinyeId: publishedJinye.id,
      userId: '01VIEWER00000000000001',
    });
    expect(activity.safe).not.toHaveBeenCalled();

    await new ListJinyeReactorsUseCase(jinyeRepo, reactions).execute({
      jinyeId: publishedJinye.id,
      viewerUserId: '01VIEWER00000000000001',
      limit: 999,
    });
    expect(reactions.listReactors).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 50 }),
    );
    await new ListJinyeReactorsUseCase(jinyeRepo, reactions).execute({
      jinyeId: publishedJinye.id,
      viewerUserId: '01VIEWER00000000000001',
      limit: 0,
    });
    expect(reactions.listReactors).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 1 }),
    );
    await new ListJinyeReactorsUseCase(jinyeRepo, reactions).execute({
      jinyeId: publishedJinye.id,
      viewerUserId: '01VIEWER00000000000001',
    });
    expect(reactions.listReactors).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20 }),
    );
  });
});