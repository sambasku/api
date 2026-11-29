import { describe, it, expect, vi } from 'vitest';
import {
  DeletePhotoLoveUseCase,
  GetPhotoLoveUseCase,
  LoveCountsUseCase,
  PutPhotoLoveUseCase,
} from '../../application/use-cases/photo-love.use-cases';
import type { ResolvedPhoto } from '@/modules/photo-comment/domain/entities/photo-comment.entity';
import type { PhotoResolver } from '@/modules/photo-comment/domain/repositories/photo-comment.repository';
import type { PhotoLoveRepository } from '../../domain/repositories/photo-love.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import { photoNotificationActionValue } from '@/modules/photo-comment/application/use-cases/photo-comment.use-cases';

const UPLOADER = '01UPLOADER00000000000000001';
const LOVER = '01LOVERUSER00000000000000001';
const PHOTO_REF = '01PHOTO0000000000000000001';

const photo: ResolvedPhoto = {
  kind: 'place',
  ref: PHOTO_REF,
  hostId: '01PLACE000000000000000001',
  hostKey: 'pantai-tanjung-batu',
  hostLabel: 'Pantai Tanjung Batu',
  uploaderId: UPLOADER,
};

const stockPhoto: ResolvedPhoto = { ...photo, uploaderId: null };

function makeRepo(over: Partial<PhotoLoveRepository> = {}): PhotoLoveRepository {
  return {
    putLove: vi.fn().mockResolvedValue({
      love: {
        id: '01LOVE000000000000000000001',
        userId: LOVER,
        photoKind: 'place',
        photoRef: PHOTO_REF,
        createdAt: new Date(),
      },
      created: true,
    }),
    deleteLove: vi.fn().mockResolvedValue(true),
    hasLove: vi.fn().mockResolvedValue(false),
    countByPhoto: vi.fn().mockResolvedValue(1),
    countByPhotos: vi.fn().mockResolvedValue({ [PHOTO_REF]: 1 }),
    listLovedRefs: vi.fn().mockResolvedValue(new Set([PHOTO_REF])),
    ...over,
  };
}

function makeResolver(result: ResolvedPhoto | null = photo): PhotoResolver {
  return { resolve: vi.fn().mockResolvedValue(result) };
}

function makeNotify() {
  return {
    userRepo: {
      findById: vi.fn().mockResolvedValue({
        id: LOVER,
        username: 'pencinta',
        displayName: 'Pencinta',
      }),
    },
    inbox: { execute: vi.fn().mockResolvedValue(undefined) },
    notifyUser: { execute: vi.fn().mockResolvedValue(undefined) },
    pushCooldown: {
      maySend: vi.fn().mockResolvedValue(true),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    },
  };
}

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));

describe('PutPhotoLoveUseCase', () => {
  it('love baru: count + notif uploader + activity', async () => {
    const repo = makeRepo();
    const notify = makeNotify();
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new PutPhotoLoveUseCase(
      repo,
      makeResolver(),
      activity as never,
      notify as never,
    );
    const out = await uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER });
    expect(out).toEqual({ count: 1, loved_by_me: true });
    expect(notify.inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: UPLOADER,
        type: 'photo_love',
        actionValue: photoNotificationActionValue(photo),
      }),
    );
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'photo_loved',
        actorId: LOVER,
        hidden: false,
      }),
    );
  });

  it('idempotent: tanpa notif ulang', async () => {
    const repo = makeRepo({
      putLove: vi.fn().mockResolvedValue({
        love: {
          id: '01LOVE000000000000000000001',
          userId: LOVER,
          photoKind: 'place',
          photoRef: PHOTO_REF,
          createdAt: new Date(),
        },
        created: false,
      }),
      countByPhoto: vi.fn().mockResolvedValue(3),
    });
    const notify = makeNotify();
    const activity = { safe: vi.fn() };
    const uc = new PutPhotoLoveUseCase(
      repo,
      makeResolver(),
      activity as never,
      notify as never,
    );
    const out = await uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER });
    expect(out.count).toBe(3);
    expect(notify.inbox.execute).not.toHaveBeenCalled();
    expect(activity.safe).not.toHaveBeenCalled();
  });

  it('self-love: tanpa notif', async () => {
    const repo = makeRepo();
    const notify = makeNotify();
    const uc = new PutPhotoLoveUseCase(
      repo,
      makeResolver({ ...photo, uploaderId: LOVER }),
      undefined,
      notify as never,
    );
    await uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER });
    expect(notify.inbox.execute).not.toHaveBeenCalled();
  });

  it('stock: tanpa notif', async () => {
    const repo = makeRepo();
    const notify = makeNotify();
    const uc = new PutPhotoLoveUseCase(
      repo,
      makeResolver(stockPhoto),
      undefined,
      notify as never,
    );
    await uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER });
    expect(notify.inbox.execute).not.toHaveBeenCalled();
  });

  it('foto hilang: 404', async () => {
    const uc = new PutPhotoLoveUseCase(makeRepo(), makeResolver(null));
    await expect(
      uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('DeletePhotoLoveUseCase', () => {
  it('unlove: hide activity, tanpa tarik inbox', async () => {
    const repo = makeRepo({ countByPhoto: vi.fn().mockResolvedValue(0) });
    const activity = { safe: vi.fn().mockResolvedValue(undefined) };
    const uc = new DeletePhotoLoveUseCase(
      repo,
      makeResolver(),
      activity as never,
    );
    const out = await uc.execute({ kind: 'place', ref: PHOTO_REF, userId: LOVER });
    expect(out).toEqual({ count: 0, loved_by_me: false });
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'photo_loved',
        hidden: true,
      }),
    );
  });
});

describe('GetPhotoLoveUseCase + LoveCountsUseCase', () => {
  it('get: loved_by_me false untuk anon', async () => {
    const uc = new GetPhotoLoveUseCase(makeRepo(), makeResolver());
    const out = await uc.execute({ kind: 'place', ref: PHOTO_REF });
    expect(out).toEqual({ count: 1, loved_by_me: false });
  });

  it('counts batch + loved_by_me', async () => {
    const uc = new LoveCountsUseCase(makeRepo());
    const out = await uc.execute({
      kind: 'place',
      refs: [PHOTO_REF, 'other'],
      userId: LOVER,
    });
    expect(out.counts[PHOTO_REF]).toBe(1);
    expect(out.loved_by_me[PHOTO_REF]).toBe(true);
    expect(out.loved_by_me.other).toBe(false);
  });
});
