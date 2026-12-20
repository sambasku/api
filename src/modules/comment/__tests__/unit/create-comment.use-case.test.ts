import { describe, it, expect, vi } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { CreateCommentUseCase } from '../../application/use-cases/create-comment.use-case';
import { DeleteCommentUseCase } from '../../application/use-cases/delete-comment.use-case';
import { TakedownCommentUseCase } from '../../application/use-cases/takedown-comment.use-case';
import type { Comment } from '../../domain/entities/comment.entity';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';

const WORD = '01JDWORDMAKATN0000000000A';
const AUTHOR = '01JDUSERAUTHOR00000000000A';
const ADMIN = '01JDUSERADMIN000000000000A';
const OTHER = '01JDUSEROTHER000000000000A';
const OWNER = '01JDUSEROWNER000000000000A';

function makeComment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: '01JDCOMMENTMAKATN00000000A',
    wordId: WORD,
    wordLemma: 'makatn',
    userId: AUTHOR,
    username: 'budi',
    displayName: 'budi',
    avatarUrl: null,
    userRole: 'contributor',
    sponsorTier: null,
    displayedRoleBadge: null,
    body: 'halo',
    bodyOriginal: null,
    stickerId: null,
    audio: null,
    image: null,
    status: 'published',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date('2026-09-18T10:00:00Z'),
    updatedAt: null,
    isEdited: false,
    ...overrides,
  };
}

describe('applyBlocklistFilter', () => {
  it('mengganti whole-word case-insensitive dengan ***', () => {
    expect(applyBlocklistFilter('Ini Bodoh sekali', ['bodoh'])).toBe('Ini *** sekali');
    expect(applyBlocklistFilter('bodohan tetap', ['bodoh'])).toBe('bodohan tetap');
  });
});

describe('CreateCommentUseCase', () => {
  it('word hilang → 404; sukses → published + body terfilter + audit', async () => {
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: 'Ini *** sekali' })),
      findById: vi.fn().mockResolvedValue(makeComment({ body: 'Ini *** sekali' })),
      listDistinctCommenterUserIds: vi.fn().mockResolvedValue([AUTHOR]),
    };
    const wordRepo = { findById: vi.fn().mockResolvedValue(null) };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue(['bodoh']) };

    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
    );

    await expect(
      uc.execute({ wordId: WORD, userId: AUTHOR, role: 'contributor', body: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);

    wordRepo.findById.mockResolvedValue({
      id: WORD,
      status: 'published',
      lemma: 'makatn',
      createdBy: null,
    });
    const created = await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: 'Ini Bodoh sekali',
    });
    expect(commentRepo.create).toHaveBeenCalledWith({
      wordId: WORD,
      parentId: null,
      userId: AUTHOR,
      body: 'Ini *** sekali',
      bodyOriginal: 'Ini Bodoh sekali',
      stickerId: null,
      image: null,
    });
    expect(created.status).toBe('published');
    expect(auditRepo.record).toHaveBeenCalled();
  });

  it('sticker_id aktif lolos; unknown ditolak; tidak boleh bareng image', async () => {
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: '', stickerId: 'cheer' })),
      findById: vi.fn(),
      listDistinctCommenterUserIds: vi.fn().mockResolvedValue([]),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: null,
      }),
    };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue([]) };
    const stickerRepo = {
      findActiveById: vi.fn().mockImplementation(async (id: string) =>
        id === 'cheer'
          ? { id: 'cheer', imageUrl: 'https://cdn.example/cheer.png', playOnce: false }
          : null,
      ),
    };
    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      stickerRepo as never,
    );

    await expect(
      uc.execute({
        wordId: WORD,
        userId: AUTHOR,
        role: 'contributor',
        body: '',
        stickerId: 'ghost',
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      uc.execute({
        wordId: WORD,
        userId: AUTHOR,
        role: 'contributor',
        body: '',
        stickerId: 'cheer',
        image: { url: 'https://ik.example/a.jpg', providerFileId: 'file1' },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: '',
      stickerId: 'cheer',
    });
    expect(commentRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ stickerId: 'cheer', image: null, body: '' }),
    );
  });

  it('top-level: notif inbox + push ke pemilik konten saja (bukan aktor / eks-komentator)', async () => {
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: 'Halo semua' })),
      findById: vi.fn().mockResolvedValue(makeComment({ body: 'Halo semua' })),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: OWNER,
      }),
    };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue([]) };
    const userRepo = {
      findById: vi.fn().mockResolvedValue({
        id: AUTHOR,
        displayName: 'John Doe',
        username: 'johndoe',
      }),
    };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(true),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };

    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
      userRepo as never,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: 'Halo semua',
    });

    const expectedBody = 'John Doe juga berkomentar di "makatn": Halo semua';
    expect(inbox.execute).toHaveBeenCalledTimes(1);
    expect(notifyUser.execute).toHaveBeenCalledTimes(1);
    expect(pushCooldown.touchAfterSend).toHaveBeenCalledTimes(1);

    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        type: 'word_comment',
        targetKind: 'word',
        targetId: WORD,
        actorId: AUTHOR,
        title: 'Komentar baru',
        body: expectedBody,
        refreshOnConflict: true,
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        title: 'Komentar baru',
        body: expectedBody,
        actorId: AUTHOR,
        data: expect.objectContaining({
          type: 'word_comment',
          target_kind: 'word',
          target_id: WORD,
          action_kind: 'word',
          action_value: WORD,
        }),
      }),
    );
  });

  it('cooldown aktif → inbox tetap, push di-skip', async () => {
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: 'lagi' })),
      findById: vi.fn().mockResolvedValue(makeComment({ body: 'lagi' })),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: OTHER,
      }),
    };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue([]) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(false),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };

    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
      undefined,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: 'lagi',
    });

    expect(inbox.execute).toHaveBeenCalledTimes(1);
    expect(notifyUser.execute).not.toHaveBeenCalled();
    expect(pushCooldown.touchAfterSend).not.toHaveBeenCalled();
  });

  it('mention peserta lama → hanya notif komentar, tanpa notif mention (#198)', async () => {
    const mentionBody = '@owner setuju banget dengan @admin di atas';
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: mentionBody })),
      findById: vi.fn().mockResolvedValue(makeComment({ body: mentionBody })),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: OWNER,
      }),
    };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue([]) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(true),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
      {
        findById: vi.fn().mockResolvedValue({
          id: AUTHOR,
          username: 'budi',
          displayName: 'budi',
        }),
        // OWNER (pemilik, peserta) di-mention; ADMIN (non-peserta) juga di-mention.
        findMentionableByUsernames: vi
          .fn()
          .mockImplementation(async (names: string[]) => {
            const out: Array<{ id: string; username: string; displayName: string }> = [];
            for (const username of names) {
              const lower = username.toLowerCase();
              if (lower === 'owner') {
                out.push({ id: OWNER, username: 'owner', displayName: 'Pemilik' });
              } else if (lower === 'admin') {
                out.push({ id: ADMIN, username: 'admin', displayName: 'Admin Jaya' });
              }
            }
            return out;
          }),
      } as never,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: mentionBody,
    });

    // Peserta selain aktor (OWNER) dapat notif komentar; hanya non-peserta (ADMIN) dapat mention.
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, type: 'word_comment' }),
    );
    expect(inbox.execute).not.toHaveBeenCalledWith(
      expect.objectContaining({ userId: AUTHOR, type: 'word_comment' }),
    );
    expect(inbox.execute).not.toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, type: 'word_comment_mention' }),
    );
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ADMIN,
        type: 'word_comment_mention',
      }),
    );
    // Total inbox: 1 comment (OWNER) + 1 mention (ADMIN, non-peserta) = 2, bukan 3.
    expect(inbox.execute).toHaveBeenCalledTimes(2);
    expect(notifyUser.execute).toHaveBeenCalledTimes(2);
  });

  it('gagal notify tidak menggagalkan create', async () => {
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment()),
      findById: vi.fn().mockResolvedValue(makeComment()),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: OWNER,
      }),
    };
    const auditRepo = { record: vi.fn() };
    const blocklistRepo = { listAllActiveWords: vi.fn().mockResolvedValue([]) };

    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      auditRepo as never,
      blocklistRepo as never,
      undefined,
      { execute: vi.fn().mockRejectedValue(new Error('inbox down')) } as never,
      { execute: vi.fn() } as never,
    );

    await expect(
      uc.execute({ wordId: WORD, userId: AUTHOR, role: 'contributor', body: 'ok' }),
    ).resolves.toMatchObject({ id: '01JDCOMMENTMAKATN00000000A' });
  });

  it('balasan: notif ke pemilik konten + penulis induk', async () => {
    const PARENT_COMMENT = '01JDCOMPARENT000000000000A';
    const commentRepo = {
      create: vi.fn().mockResolvedValue(makeComment({ body: 'Balasan C' })),
      findById: vi.fn().mockImplementation(async (id: string) => {
        if (id === PARENT_COMMENT) {
          return makeComment({ id: PARENT_COMMENT, userId: OTHER, body: 'Komentar B' });
        }
        return makeComment({ body: 'Balasan C' });
      }),
    };
    const wordRepo = {
      findById: vi.fn().mockResolvedValue({
        id: WORD,
        status: 'published',
        lemma: 'makatn',
        createdBy: OWNER,
      }),
    };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const pushCooldown = {
      maySend: vi.fn().mockResolvedValue(true),
      touchAfterSend: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new CreateCommentUseCase(
      commentRepo as never,
      wordRepo as never,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn().mockResolvedValue([]) } as never,
      {
        findById: vi.fn().mockResolvedValue({
          id: AUTHOR,
          displayName: 'Citra',
          username: 'citra',
        }),
      } as never,
      inbox as never,
      notifyUser as never,
      pushCooldown as never,
    );

    await uc.execute({
      wordId: WORD,
      userId: AUTHOR,
      role: 'contributor',
      body: 'Balasan C',
      parentId: PARENT_COMMENT,
    });

    const notified = new Set(
      inbox.execute.mock.calls.map((c: unknown[]) => (c[0] as { userId: string }).userId),
    );
    expect(notified).toEqual(new Set([OWNER, OTHER]));
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OTHER,
        body: expect.stringContaining('membalas komentar'),
      }),
    );
  });
});

describe('DeleteCommentUseCase', () => {
  it('penulis OK; non-penulis 403; admin juga 403 (pakai takedown)', async () => {
    const comment = makeComment();
    const commentRepo = {
      findById: vi.fn().mockResolvedValue(comment),
      markDeletedByAuthor: vi.fn().mockResolvedValue(true),
    };
    const auditRepo = { record: vi.fn() };
    const uc = new DeleteCommentUseCase(commentRepo as never, auditRepo as never);

    await uc.execute({ commentId: comment.id, actorId: AUTHOR, role: 'contributor' });
    expect(commentRepo.markDeletedByAuthor).toHaveBeenCalledWith(comment.id, AUTHOR);

    await expect(
      uc.execute({ commentId: comment.id, actorId: OTHER, role: 'contributor' }),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      uc.execute({ commentId: comment.id, actorId: ADMIN, role: 'admin' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('TakedownCommentUseCase', () => {
  it('sukses taken_down; race → 409 COMMENT_ALREADY_MODERATED', async () => {
    const comment = makeComment();
    const commentRepo = {
      findById: vi
        .fn()
        .mockResolvedValueOnce(comment)
        .mockResolvedValueOnce({ ...comment, status: 'taken_down', reviewedBy: ADMIN, reviewedAt: new Date() }),
      takedown: vi.fn().mockResolvedValue(true),
    };
    const auditRepo = { record: vi.fn() };
    const uc = new TakedownCommentUseCase(commentRepo as never, auditRepo as never);

    const result = await uc.execute({ commentId: comment.id, reviewerId: ADMIN });
    expect(result.status).toBe('taken_down');
    expect(auditRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'takedown', newData: { status: 'taken_down' } }),
    );

    commentRepo.takedown.mockResolvedValue(false);
    commentRepo.findById.mockResolvedValue(comment);
    await expect(uc.execute({ commentId: comment.id, reviewerId: ADMIN })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});
