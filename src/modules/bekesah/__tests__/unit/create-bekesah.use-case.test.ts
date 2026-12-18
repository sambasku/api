import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError, RateLimitedError, ValidationError } from '@/shared/errors/app-error';
import type { BekesahCard } from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { CreateBekesahUseCase } from '../../application/use-cases/create-bekesah.use-case';
import { DeleteBekesahUseCase } from '../../application/use-cases/delete-bekesah.use-case';
import { ListFollowingBekesahUseCase } from '../../application/use-cases/list-following-bekesah.use-case';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn(async () => undefined),
}));

vi.mock('@/shared/moderation/assert-ugc-text-quality-with-strike', () => ({
  assertUgcTextQualityWithStrike: vi.fn(async (text: string) => text),
}));

const IMAGE =
  '![pasar](https://cdn.jsdelivr.net/gh/sambasku/data@main/icon.png)';

function card(over: Partial<BekesahCard> = {}): BekesahCard {
  return {
    id: '01BEKESAH0000000000000001',
    userId: '01USER00000000000000000001',
    username: 'budi',
    displayName: 'Budi',
    avatarUrl: null,
    bodyMarkdown: 'pagi',
    status: 'published',
    lat: null,
    lng: null,
    locationLabel: null,
    commentCount: 0,
    repostCount: 0,
    reactionCount: 0,
    repostOfId: null,
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    updatedAt: new Date('2026-12-18T00:00:00.000Z'),
    ...over,
  };
}

function repo(over: Partial<BekesahRepository> = {}): BekesahRepository {
  return {
    create: vi.fn(async () => card()),
    findById: vi.fn(async () => null),
    findVisibleById: vi.fn(async () => null),
    listFollowing: vi.fn(async () => ({ items: [], hasMore: false })),
    listPublishedByUser: vi.fn(async () => ({ items: [], hasMore: false })),
    countOriginalsSince: vi.fn(async () => 0),
    oldestOriginalSince: vi.fn(async () => null),
    markDeletedByAuthor: vi.fn(async () => true),
    createRepost: vi.fn(async () => card()),
    findPlainRepostByUser: vi.fn(async () => null),
    adjustCount: vi.fn(async () => undefined),
    ...over,
  };
}

describe('CreateBekesahUseCase', () => {
  const audit = { record: vi.fn(async () => undefined) };
  const blocklist = { listAllActiveWords: vi.fn(async () => []) };
  const safe = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menolak isi kosong', async () => {
    const uc = new CreateBekesahUseCase(repo(), audit, blocklist, undefined, { safe });
    await expect(uc.execute({ userId: 'u1', bodyMarkdown: '   ' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(safe).not.toHaveBeenCalled();
  });

  it('menerima teks, gambar allowlist, atau lokasi saja', async () => {
    const store = repo();
    const uc = new CreateBekesahUseCase(store, audit, blocklist, undefined, { safe });
    await uc.execute({ userId: 'u1', bodyMarkdown: 'Pagi di pasar.' });
    await uc.execute({ userId: 'u1', bodyMarkdown: IMAGE });
    await uc.execute({ userId: 'u1', lat: 1.35, lng: 109.3, locationLabel: 'Sambas' });
    expect(store.create).toHaveBeenCalledTimes(3);
    expect(safe).toHaveBeenCalledTimes(3);
    const first = safe.mock.calls[0] as unknown as [{ kind: string; dedupeKey: string }];
    expect(first[0].kind).toBe('bekesah_created');
    expect(first[0].dedupeKey).toContain('bekesah:');
  });

  it('menolak lat tanpa lng', async () => {
    const uc = new CreateBekesahUseCase(repo(), audit, blocklist, undefined, { safe });
    await expect(uc.execute({ userId: 'u1', lat: 1.2 })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('kuota 10 per jam', async () => {
    const store = repo({
      countOriginalsSince: vi.fn(async () => 10),
      oldestOriginalSince: vi.fn(async () => new Date(Date.now() - 60_000)),
    });
    const uc = new CreateBekesahUseCase(store, audit, blocklist, undefined, { safe });
    await expect(
      uc.execute({ userId: 'u1', bodyMarkdown: 'Masih pagi di Sambas.' }),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(store.create).not.toHaveBeenCalled();
  });

  it('notifikasi follower notify_bekesah, skip yang diblok', async () => {
    const store = repo();
    const inbox = vi.fn(async () => undefined);
    const push = vi.fn(async () => undefined);
    const follows = {
      listBekesahNotifyFollowerIds: vi.fn(async () => ['f-on', 'f-blocked', 'u1']),
    };
    const blocks = {
      blockedEitherWayPeerIds: vi.fn(async () => ['f-blocked']),
    };
    const users = {
      findById: vi.fn(async () => ({ displayName: 'Budi', username: 'budi' })),
    };
    const uc = new CreateBekesahUseCase(store, audit, blocklist, undefined, { safe }, {
      follows,
      blocks,
      users,
      inbox: { execute: inbox },
      push: { execute: push },
    });
    await uc.execute({ userId: 'u1', bodyMarkdown: 'Pagi di pasar Sambas.' });
    expect(follows.listBekesahNotifyFollowerIds).toHaveBeenCalledWith('u1', 20);
    expect(blocks.blockedEitherWayPeerIds).toHaveBeenCalledWith('u1', ['f-on', 'f-blocked']);
    expect(inbox).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    const inboxCall = inbox.mock.calls[0] as unknown as [
      { userId: string; type: string; targetKind: string; actionKind: string },
    ];
    expect(inboxCall[0].userId).toBe('f-on');
    expect(inboxCall[0].type).toBe('bekesah_created');
    expect(inboxCall[0].targetKind).toBe('bekesah');
    expect(inboxCall[0].actionKind).toBe('bekesah');
  });

  it('gagal kirim notifikasi tidak membatalkan create', async () => {
    const store = repo();
    const uc = new CreateBekesahUseCase(store, audit, blocklist, undefined, { safe }, {
      follows: {
        listBekesahNotifyFollowerIds: vi.fn(async () => {
          throw new Error('db down');
        }),
      },
      blocks: { blockedEitherWayPeerIds: vi.fn(async () => []) },
      users: { findById: vi.fn(async () => null) },
      inbox: { execute: vi.fn() },
      push: { execute: vi.fn() },
    });
    await expect(
      uc.execute({ userId: 'u1', bodyMarkdown: 'Pagi di pasar Sambas.' }),
    ).resolves.toMatchObject({ id: '01BEKESAH0000000000000001' });
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  it('indeks hashtag lewat stripMarkdown (#sambas), heading ditolak', async () => {
    const store = repo();
    const indexHashtags = vi.fn(async () => undefined);
    const clearHashtagsForSource = vi.fn(async () => undefined);
    const uc = new CreateBekesahUseCase(
      store,
      audit,
      blocklist,
      undefined,
      { safe },
      undefined,
      { indexHashtags, clearHashtagsForSource },
    );

    await uc.execute({
      userId: 'u1',
      bodyMarkdown: 'Pagi di **pasar** #sambas ya.',
    });
    expect(indexHashtags).toHaveBeenCalledTimes(1);
    const call = indexHashtags.mock.calls[0] as unknown as [
      {
        sourceKind: string;
        sourceId: string;
        authorId: string;
        body: string;
      },
    ];
    expect(call[0].sourceKind).toBe('bekesah');
    expect(call[0].sourceId).toBe('01BEKESAH0000000000000001');
    expect(call[0].authorId).toBe('01USER00000000000000000001');
    expect(call[0].body).toBe('Pagi di pasar #sambas ya.');
    expect(call[0].body).not.toContain('**');

    await expect(
      uc.execute({ userId: 'u1', bodyMarkdown: '# Judul\nisi' }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(indexHashtags).toHaveBeenCalledTimes(1);
  });
});

describe('DeleteBekesahUseCase', () => {
  it('bukan penulis dianggap tidak ada', async () => {
    const store = repo({
      findById: vi.fn(async () => ({
        id: '01BEKESAH0000000000000001',
        userId: 'owner',
        bodyMarkdown: 'x',
        status: 'published' as const,
        repostOfId: null,
        lat: null,
        lng: null,
        locationLabel: null,
        commentCount: 0,
        repostCount: 0,
        reactionCount: 0,
        createdAt: new Date(),
        updatedAt: null,
      })),
    });
    const uc = new DeleteBekesahUseCase(store, { record: vi.fn() });
    await expect(uc.execute({ id: '01BEKESAH0000000000000001', userId: 'lain' })).rejects.toThrow(
      'Bekesah tidak ditemukan',
    );
  });

  it('clear hashtag saat hapus milik sendiri', async () => {
    const clearHashtagsForSource = vi.fn(async () => undefined);
    const store = repo({
      findById: vi.fn(async () => ({
        id: '01BEKESAH0000000000000001',
        userId: 'owner',
        bodyMarkdown: '#sambas pagi',
        status: 'published' as const,
        repostOfId: null,
        lat: null,
        lng: null,
        locationLabel: null,
        commentCount: 0,
        repostCount: 0,
        reactionCount: 0,
        createdAt: new Date(),
        updatedAt: null,
      })),
      markDeletedByAuthor: vi.fn(async () => true),
    });
    const uc = new DeleteBekesahUseCase(store, { record: vi.fn() }, {
      indexHashtags: vi.fn(),
      clearHashtagsForSource,
    });
    await uc.execute({ id: '01BEKESAH0000000000000001', userId: 'owner' });
    expect(clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'bekesah',
      sourceId: '01BEKESAH0000000000000001',
    });
  });
});

describe('ListFollowingBekesahUseCase', () => {
  it('graf follow kosong = daftar kosong', async () => {
    const store = repo();
    const uc = new ListFollowingBekesahUseCase(store);
    const page = await uc.execute({ viewerId: 'u1', limit: 20 });
    expect(page.items).toEqual([]);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });
});
