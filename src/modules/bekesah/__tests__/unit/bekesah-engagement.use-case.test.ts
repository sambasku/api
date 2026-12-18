import { describe, expect, it, vi } from 'vitest';
import { ConflictError, ForbiddenError, ValidationError } from '@/shared/errors/app-error';
import { CreateBekesahCommentUseCase } from '../../application/use-cases/create-bekesah-comment.use-case';
import { DeleteBekesahCommentUseCase } from '../../application/use-cases/delete-bekesah-comment.use-case';
import {
  PutBekesahReactionUseCase,
  DeleteBekesahReactionUseCase,
} from '../../application/use-cases/bekesah-reaction.use-cases';
import { RepostBekesahUseCase } from '../../application/use-cases/repost-bekesah.use-case';
import { UnrepostBekesahUseCase } from '../../application/use-cases/unrepost-bekesah.use-case';
import type { BekesahRecord } from '../../domain/entities/bekesah.entity';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn(async () => undefined),
}));

vi.mock('@/shared/moderation/assert-ugc-text-quality-with-strike', () => ({
  assertUgcTextQualityWithStrike: vi.fn(async (text: string) => text),
}));

vi.mock('@/modules/comment-blocklist/application/utils/apply-blocklist-filter', () => ({
  applyBlocklistFilter: vi.fn((text: string) => text),
}));

const AUTHOR = '01AUTHORBEKESAH00000000001';
const ACTOR = '01ACTORBEKESAH000000000001';
const POST = '01BEKESAHPOST0000000000001';

function post(over: Partial<BekesahRecord> = {}): BekesahRecord {
  return {
    id: POST,
    userId: AUTHOR,
    bodyMarkdown: 'pagi',
    status: 'published',
    repostOfId: null,
    lat: null,
    lng: null,
    locationLabel: null,
    commentCount: 0,
    repostCount: 0,
    reactionCount: 0,
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    updatedAt: null,
    ...over,
  };
}

describe('CreateBekesahCommentUseCase', () => {
  it('menolak teks kosong dan mencatat event saat berhasil', async () => {
    const posts = {
      findById: vi.fn(async () => post()),
      adjustCount: vi.fn(async () => undefined),
    };
    const comments = {
      create: vi.fn(async () => ({
        id: '01COMMENT00000000000000001',
        bekesahId: POST,
        userId: ACTOR,
        username: 'ani',
        displayName: 'Ani',
        avatarUrl: null,
        body: 'mantap',
        createdAt: new Date(),
        updatedAt: null,
      })),
    };
    const safe = vi.fn(async () => undefined);
    const uc = new CreateBekesahCommentUseCase(
      posts,
      comments as never,
      { record: vi.fn(async () => undefined) },
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      { safe },
    );
    await expect(uc.execute({ bekesahId: POST, userId: ACTOR, body: '  ' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const created = await uc.execute({ bekesahId: POST, userId: ACTOR, body: 'mantap' });
    expect(created.body).toBe('mantap');
    expect(posts.adjustCount).toHaveBeenCalledWith(POST, 'comment', 1);
    const event = safe.mock.calls[0] as unknown as [{ kind: string; dedupeKey: string }];
    expect(event[0].kind).toBe('bekesah_comment_created');
    expect(event[0].dedupeKey).toBe('bekesah_comment:01COMMENT00000000000000001');
  });

  it('403 bila blok either-way', async () => {
    const comments = { create: vi.fn() };
    const uc = new CreateBekesahCommentUseCase(
      { findById: vi.fn(async () => post()), adjustCount: vi.fn() },
      comments as never,
      { record: vi.fn() },
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      { isBlockedEitherWay: vi.fn(async () => true) },
    );
    await expect(
      uc.execute({ bekesahId: POST, userId: ACTOR, body: 'halo' }),
    ).rejects.toMatchObject({ errorCode: 'BLOCKED_INTERACTION', statusCode: 403 });
    expect(comments.create).not.toHaveBeenCalled();
  });
});

describe('DeleteBekesahCommentUseCase', () => {
  it('bukan penulis ditolak dan milik sendiri mengurangi hitungan', async () => {
    const comments = {
      findById: vi.fn(async () => ({
        id: '01COMMENT00000000000000001',
        bekesahId: POST,
        userId: ACTOR,
        body: 'halo',
        status: 'published' as const,
        createdAt: new Date(),
        updatedAt: null,
      })),
      markDeletedByAuthor: vi.fn(async () => true),
      create: vi.fn(),
      listPublished: vi.fn(),
    };
    const posts = { adjustCount: vi.fn(async () => undefined) };
    const uc = new DeleteBekesahCommentUseCase(posts, comments, {
      record: vi.fn(async () => undefined),
    });
    await expect(
      uc.execute({ bekesahId: POST, id: '01COMMENT00000000000000001', userId: AUTHOR }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await uc.execute({ bekesahId: POST, id: '01COMMENT00000000000000001', userId: ACTOR });
    expect(posts.adjustCount).toHaveBeenCalledWith(POST, 'comment', -1);
  });
});

describe('Bekesah reactions', () => {
  const summary = { countsByKind: { love: 1 }, total: 1, myKind: 'love' as const };

  it('insert menaikkan reaction_count, ganti jenis tidak', async () => {
    const posts = {
      findById: vi.fn(async () => post()),
      adjustCount: vi.fn(async () => undefined),
    };
    const reactions = {
      upsert: vi
        .fn()
        .mockResolvedValueOnce({ inserted: true, previousKind: null })
        .mockResolvedValueOnce({ inserted: false, previousKind: 'love' }),
      getSummary: vi.fn(async () => summary),
      delete: vi.fn(),
    };
    const safe = vi.fn(async () => undefined);
    const uc = new PutBekesahReactionUseCase(posts, { findById: vi.fn() }, reactions, { safe });
    await uc.execute({ bekesahId: POST, userId: ACTOR, kind: 'love' });
    await uc.execute({ bekesahId: POST, userId: ACTOR, kind: 'haha' });
    expect(posts.adjustCount).toHaveBeenCalledTimes(1);
    expect(posts.adjustCount).toHaveBeenCalledWith(POST, 'reaction', 1);
    expect(safe).toHaveBeenCalledTimes(2);
    const first = safe.mock.calls[0] as unknown as [{ kind: string; hidden: boolean }];
    expect(first[0].kind).toBe('bekesah_reacted');
    expect(first[0].hidden).toBe(false);
  });

  it('reaksi komentar tidak mengubah reaction_count post', async () => {
    const posts = {
      findById: vi.fn(async () => post()),
      adjustCount: vi.fn(),
    };
    const comments = {
      findById: vi.fn(async () => ({
        id: '01COMMENT00000000000000001',
        bekesahId: POST,
        userId: AUTHOR,
        body: 'halo',
        status: 'published' as const,
        createdAt: new Date(),
        updatedAt: null,
      })),
    };
    const reactions = {
      upsert: vi.fn(async () => ({ inserted: true, previousKind: null })),
      getSummary: vi.fn(async () => summary),
      delete: vi.fn(),
    };
    const uc = new PutBekesahReactionUseCase(posts, comments, reactions, { safe: vi.fn() });
    await uc.execute({
      bekesahId: POST,
      commentId: '01COMMENT00000000000000001',
      userId: ACTOR,
      kind: 'wow',
    });
    expect(posts.adjustCount).not.toHaveBeenCalled();
  });

  it('cabut reaksi menurunkan hitungan dan menyembunyikan event', async () => {
    const posts = {
      findById: vi.fn(async () => post()),
      adjustCount: vi.fn(async () => undefined),
    };
    const reactions = {
      delete: vi.fn(async () => true),
      getSummary: vi.fn(async () => ({ countsByKind: {}, total: 0, myKind: null })),
      upsert: vi.fn(),
    };
    const safe = vi.fn(async () => undefined);
    const uc = new DeleteBekesahReactionUseCase(posts, { findById: vi.fn() }, reactions, { safe });
    await uc.execute({ bekesahId: POST, userId: ACTOR });
    expect(posts.adjustCount).toHaveBeenCalledWith(POST, 'reaction', -1);
    const event = safe.mock.calls[0] as unknown as [{ hidden: boolean }];
    expect(event[0].hidden).toBe(true);
  });

  it('403 bila diblokir', async () => {
    const reactions = { upsert: vi.fn(), getSummary: vi.fn(), delete: vi.fn() };
    const uc = new PutBekesahReactionUseCase(
      { findById: vi.fn(async () => post()), adjustCount: vi.fn() },
      { findById: vi.fn() },
      reactions,
      undefined,
      { isBlockedEitherWay: vi.fn(async () => true) },
    );
    await expect(
      uc.execute({ bekesahId: POST, userId: ACTOR, kind: 'love' }),
    ).rejects.toMatchObject({ errorCode: 'BLOCKED_INTERACTION' });
    expect(reactions.upsert).not.toHaveBeenCalled();
  });
});

describe('RepostBekesahUseCase', () => {
  it('menolak repost milik sendiri, repost bertingkat, dan duplikat', async () => {
    const own = new RepostBekesahUseCase(
      {
        findById: vi.fn(async () => post({ userId: ACTOR })),
        findPlainRepostByUser: vi.fn(),
        createRepost: vi.fn(),
        adjustCount: vi.fn(),
      },
      { record: vi.fn() },
    );
    await expect(own.execute({ bekesahId: POST, userId: ACTOR })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    const nested = new RepostBekesahUseCase(
      {
        findById: vi.fn(async () => post({ repostOfId: '01OTHER0000000000000000001' })),
        findPlainRepostByUser: vi.fn(),
        createRepost: vi.fn(),
        adjustCount: vi.fn(),
      },
      { record: vi.fn() },
    );
    await expect(nested.execute({ bekesahId: POST, userId: ACTOR })).rejects.toBeInstanceOf(
      ValidationError,
    );

    const dup = new RepostBekesahUseCase(
      {
        findById: vi.fn(async () => post()),
        findPlainRepostByUser: vi.fn(async () => post({ id: '01REPOST000000000000000001', userId: ACTOR })),
        createRepost: vi.fn(),
        adjustCount: vi.fn(),
      },
      { record: vi.fn() },
    );
    await expect(dup.execute({ bekesahId: POST, userId: ACTOR })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('repost menaikkan hitungan dan unrepost menyembunyikan event', async () => {
    const safe = vi.fn(async () => undefined);
    const repo = {
      findById: vi.fn(async () => post()),
      findPlainRepostByUser: vi.fn(async (): Promise<BekesahRecord | null> => null),
      createRepost: vi.fn(async () => ({
        id: '01REPOST000000000000000001',
        userId: ACTOR,
        username: 'ani',
        displayName: 'Ani',
        avatarUrl: null,
        bodyMarkdown: '',
        status: 'published' as const,
        lat: null,
        lng: null,
        locationLabel: null,
        commentCount: 0,
        repostCount: 0,
        reactionCount: 0,
        repostOfId: POST,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      adjustCount: vi.fn(async () => undefined),
      markDeletedByAuthor: vi.fn(async () => true),
    };
    const created = await new RepostBekesahUseCase(repo, { record: vi.fn() }, { safe }).execute({
      bekesahId: POST,
      userId: ACTOR,
    });
    expect(created.repostOfId).toBe(POST);
    expect(repo.adjustCount).toHaveBeenCalledWith(POST, 'repost', 1);
    const event = safe.mock.calls[0] as unknown as [{ kind: string }];
    expect(event[0].kind).toBe('bekesah_reposted');

    repo.findPlainRepostByUser.mockResolvedValueOnce(
      post({ id: '01REPOST000000000000000001', userId: ACTOR, repostOfId: POST }),
    );
    await new UnrepostBekesahUseCase(repo, { record: vi.fn() }, { safe }).execute({
      bekesahId: POST,
      userId: ACTOR,
    });
    expect(repo.adjustCount).toHaveBeenCalledWith(POST, 'repost', -1);
    const hidden = safe.mock.calls[1] as unknown as [{ hidden: boolean }];
    expect(hidden[0].hidden).toBe(true);
  });

  it('403 bila diblokir', async () => {
    const repo = {
      findById: vi.fn(async () => post()),
      findPlainRepostByUser: vi.fn(),
      createRepost: vi.fn(),
      adjustCount: vi.fn(),
    };
    const uc = new RepostBekesahUseCase(repo, { record: vi.fn() }, undefined, {
      isBlockedEitherWay: vi.fn(async () => true),
    });
    await expect(uc.execute({ bekesahId: POST, userId: ACTOR })).rejects.toMatchObject({
      errorCode: 'BLOCKED_INTERACTION',
    });
    expect(repo.createRepost).not.toHaveBeenCalled();
  });
});
