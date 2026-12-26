import { describe, expect, it, vi } from 'vitest';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import { NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { CreateJinyeCommentUseCase } from '../../application/use-cases/create-jinye-comment.use-case';
import type { Jinye, JinyeComment } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn(async () => undefined),
}));

vi.mock('@/shared/moderation/assert-ugc-text-quality-with-strike', () => ({
  assertUgcTextQualityWithStrike: vi.fn(async (text: string) => text),
}));

vi.mock(
  '@/modules/comment-blocklist/application/utils/apply-blocklist-filter',
  () => ({
    applyBlocklistFilter: vi.fn((text: string) => text),
  }),
);

const ACTOR = '01ACTORJINYE00000000000000';
const JINYE_ID = '01JINYE0000000000000000001';

function makeJinye(): Jinye {
  return {
    id: JINYE_ID,
    userId: ACTOR,
    username: 'aji',
    displayName: 'Aji',
    avatarUrl: null,
    userRole: 'contributor',
    sponsorTier: null,
    displayedRoleBadge: null,
    body: 'halo',
    bodyOriginal: null,
    images: [],
    audio: null,
    repostOfId: null,
    quoteBody: null,
    status: 'published',
    publishedCommentCount: 0,
    repostCount: 0,
    createdAt: new Date(),
    updatedAt: null,
    isEdited: false,
    canvasColor: null,
    textColor: null,
  };
}

function makeComment(overrides: Partial<JinyeComment> = {}): JinyeComment {
  return {
    id: '01JINYECOMMENT000000000001',
    jinyeId: JINYE_ID,
    parentId: null,
    userId: ACTOR,
    username: 'aji',
    displayName: 'Aji',
    avatarUrl: null,
    userRole: 'contributor',
    sponsorTier: null,
    displayedRoleBadge: null,
    body: 'komen',
    bodyOriginal: null,
    stickerId: null,
    images: [],
    status: 'published',
    createdAt: new Date(),
    updatedAt: null,
    ...overrides,
  };
}

function emptyRepo(overrides: Partial<JinyeRepository> = {}): JinyeRepository {
  return {
    create: vi.fn(),
    findById: vi.fn(async () => makeJinye()),
    list: vi.fn(),
    findLatestCreatedAtByUser: vi.fn(),
    findLatestQuotaConsumingCreatedAtByUser: vi.fn(),
    updateBody: vi.fn(),
    listRevisions: vi.fn(),
    markLemmaLinksStale: vi.fn(),
    markCommentLemmaLinksStale: vi.fn(),
    findPlainRepostByUser: vi.fn(),
    adjustRepostCount: vi.fn(),
    markDeletedByAuthor: vi.fn(),
    takedown: vi.fn(),
    setAudio: vi.fn(),
    createComment: vi.fn(async () => makeComment()),
    findCommentById: vi.fn(),
    listCommentsByJinyeId: vi.fn(),
    listDistinctCommenterUserIds: vi.fn(async () => []),
    updateCommentWithRevision: vi.fn(),
    listCommentRevisions: vi.fn(),
    markCommentDeletedByAuthor: vi.fn(),
    takedownComment: vi.fn(),
    incrementPublishedCommentCount: vi.fn(),
    setStatus: vi.fn(),
    getPinnedJinyeId: vi.fn(),
    setPinnedJinyeId: vi.fn(),
    clearPinnedIf: vi.fn(),
    createLemmaLink: vi.fn(),
    findLemmaLinkById: vi.fn(),
    listLemmaLinksByJinyeId: vi.fn(),
    listActiveLemmaLinksForTarget: vi.fn(),
    updateLemmaLink: vi.fn(),
    deleteLemmaLink: vi.fn(),
    purgeViewsForAuthorExcept: vi.fn(async () => 0),
    ...overrides,
  };
}

describe('CreateJinyeCommentUseCase', () => {
  it('404 jika jinye tidak published', async () => {
    const repo = emptyRepo({
      findById: vi.fn(async () => null),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, body: 'hai' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('menolak reply ke reply (lebih dari 1 level)', async () => {
    const parent = makeComment({
      id: '01PARENT000000000000000001',
      parentId: '01GRAND000000000000000001',
    });
    const repo = emptyRepo({
      findCommentById: vi.fn(async () => parent),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'reply',
        parentId: parent.id,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('menyimpan komen top-level + activity', async () => {
    const created = makeComment({ body: 'halo juga' });
    const activity = { safe: vi.fn(async () => undefined) };
    const repo = emptyRepo({
      createComment: vi.fn(async () => created),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      activity as never,
    );
    const out = await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'halo juga',
    });
    expect(out.body).toBe('halo juga');
    expect(repo.incrementPublishedCommentCount).toHaveBeenCalledWith(JINYE_ID, 1);
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'jinye_comment_created',
        payload: 'halo juga',
      }),
    );
  });

  it('notifikasi ke owner Jinye (skip self)', async () => {
    const OWNER = '01OWNERJINYE0000000000000';
    const COMMENTER = '01COMMENTER00000000000000';
    const created = makeComment({ userId: COMMENTER, body: 'asal' });
    const inbox = { execute: vi.fn(async () => undefined) };
    const notify = { execute: vi.fn(async () => undefined) };
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
      createComment: vi.fn(async () => created),
      listDistinctCommenterUserIds: vi.fn(async () => [COMMENTER]),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      {
        findById: vi.fn(async () => ({
          displayName: 'Citra',
          username: 'citra',
        })),
      } as never,
      inbox as never,
      notify as never,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: COMMENTER,
      body: 'asal',
    });
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        type: 'jinye_comment',
        actionKind: 'jinye',
        actionValue: JINYE_ID,
        title: 'Balasan Jimu baru',
      }),
    );
    expect(notify.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        title: 'Balasan Jimu baru',
      }),
    );
  });

  it('balasan: owner dapat judul Jimu; penulis induk tetap Jinye', async () => {
    const OWNER = '01OWNERJINYE0000000000000';
    const PARENT_AUTHOR = '01PARENTAUTHOR00000000000';
    const ACTOR = '01REPLYACTOR0000000000000';
    const parent = makeComment({
      id: '01PARENTCOMMENT0000000001',
      userId: PARENT_AUTHOR,
      parentId: null,
    });
    const created = makeComment({
      userId: ACTOR,
      parentId: parent.id,
      body: 'setuju',
    });
    const inbox = {
      execute: vi.fn(async (_payload: { userId: string; title: string }) => undefined),
    };
    const notify = {
      execute: vi.fn(async (_payload: { userId: string; title: string }) => undefined),
    };
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
      findCommentById: vi.fn(async () => parent),
      createComment: vi.fn(async () => created),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      {
        findById: vi.fn(async () => ({
          displayName: 'Citra',
          username: 'citra',
        })),
      } as never,
      inbox as never,
      notify as never,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'setuju',
      parentId: parent.id,
    });
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        title: 'Balasan Jimu baru',
      }),
    );
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: PARENT_AUTHOR,
        title: 'Balasan Jinye baru',
      }),
    );
    expect(notify.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        title: 'Balasan Jimu baru',
      }),
    );
    expect(notify.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: PARENT_AUTHOR,
        title: 'Balasan Jinye baru',
      }),
    );
  });

  it('top-level: notifikasi ke owner Jinye saja (bukan eks-komentator)', async () => {
    const OWNER = '01OWNERJINYE0000000000000';
    const ACTOR = '01NEWCOMMENTER000000000000';
    const created = makeComment({ userId: ACTOR, body: 'ikut' });
    const inbox = {
      execute: vi.fn(async (_payload: { userId: string }) => undefined),
    };
    const notify = {
      execute: vi.fn(async (_payload: { userId: string }) => undefined),
    };
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
      createComment: vi.fn(async () => created),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      {
        findById: vi.fn(async () => ({
          displayName: 'Dewi',
          username: 'dewi',
        })),
      } as never,
      inbox as never,
      notify as never,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'ikut',
    });
    expect(inbox.execute).toHaveBeenCalledTimes(1);
    expect(notify.execute).toHaveBeenCalledTimes(1);
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER }),
    );
  });

  it('sticker_id aktif lolos; unknown ditolak; tidak boleh bareng images', async () => {
    const repo = emptyRepo({
      createComment: vi.fn(async () => makeComment({ body: '', stickerId: 'cheer' })),
    });
    const stickerRepo = {
      findActiveById: vi.fn(async (id: string) =>
        id === 'cheer'
          ? { id: 'cheer', imageUrl: 'https://cdn.example/cheer.png', playOnce: false }
          : null,
      ),
    };
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      stickerRepo as never,
    );

    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: '',
        stickerId: 'ghost',
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: '',
        stickerId: 'cheer',
        images: [
          {
            url: 'https://ik.example/a.jpg',
            providerFileId: 'file1',
            publicUrl: null,
            contentWarnings: [],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: '',
      stickerId: 'cheer',
    });
    expect(repo.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ body: '', stickerId: 'cheer' }),
    );
  });

  it('foto komen auto-tayang: publicUrl diisi dari url', async () => {
    const createComment = vi.fn(async () => makeComment());
    const repo = emptyRepo({ createComment });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    const url = 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/01JINYECOMMENT.jpg';
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'dengan foto',
      images: [
        {
          url,
          providerFileId: 'assets/jinye/01JINYECOMMENT.jpg',
          publicUrl: null,
          contentWarnings: [],
        },
      ],
    });
    expect(createComment).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [
          expect.objectContaining({
            url,
            publicUrl: url,
          }),
        ],
      }),
    );
  });

  function answerAskDouble() {
    return {
      assertReady: vi.fn(async () => undefined),
      commit: vi.fn(async () => ({
        wordId: '01WORD',
        meaningId: '01MEANING',
        isVerified: false,
      })),
    };
  }

  function withAnswerAsk(
    repo: JinyeRepository,
    answerAsk: ReturnType<typeof answerAskDouble>,
  ) {
    return new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      answerAsk as never,
    );
  }

  it('as_answer pada Jinye biasa hanya menyimpan komentar', async () => {
    const answerAsk = answerAskDouble();
    const repo = emptyRepo();
    const uc = withAnswerAsk(repo, answerAsk);
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'cuma komen',
      asAnswer: true,
    });
    expect(answerAsk.assertReady).not.toHaveBeenCalled();
    expect(repo.createComment).toHaveBeenCalled();
  });

  it('as_answer pada Jinye tanya menulis makna', async () => {
    const answerAsk = answerAskDouble();
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), askLemma: 'batang' })),
    });
    const uc = withAnswerAsk(repo, answerAsk);
    const out = await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'pohon tinggi',
      asAnswer: true,
    });
    expect(answerAsk.assertReady).toHaveBeenCalledOnce();
    expect(answerAsk.commit).toHaveBeenCalledOnce();
    expect(out.answerVerified).toBe(false);
  });

  it('as_answer pakai body_original bila ask_lemma tersensor di wire', async () => {
    const answerAsk = answerAskDouble();
    const repo = emptyRepo({
      findById: vi.fn(async () => ({
        ...makeJinye(),
        askLemma: '***',
        bodyOriginal: 'batang',
      })),
    });
    const uc = withAnswerAsk(repo, answerAsk);
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'pohon tinggi',
      asAnswer: true,
    });
    expect(answerAsk.assertReady).toHaveBeenCalledWith(
      expect.objectContaining({ lemma: 'batang' }),
    );
    expect(answerAsk.commit).toHaveBeenCalledWith(
      expect.objectContaining({ lemma: 'batang' }),
    );
  });

  it('tanpa flag tidak menulis makna', async () => {
    const answerAsk = answerAskDouble();
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), askLemma: 'batang' })),
    });
    const uc = withAnswerAsk(repo, answerAsk);
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'cuma komen',
    });
    expect(answerAsk.commit).not.toHaveBeenCalled();
  });

  it('gagal cek jawaban tidak menyimpan komentar', async () => {
    const answerAsk = answerAskDouble();
    answerAsk.assertReady.mockRejectedValueOnce(
      new ValidationError([{ field: 'body', message: 'Makna ini sudah ada.' }]),
    );
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), askLemma: 'batang' })),
    });
    const uc = withAnswerAsk(repo, answerAsk);
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'pohon tinggi',
        asAnswer: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(repo.createComment).not.toHaveBeenCalled();
  });

  it('gagal makna menghapus komentar baru', async () => {
    const answerAsk = answerAskDouble();
    answerAsk.commit.mockRejectedValueOnce(new Error('makna gagal'));
    const removeFreshComment = vi.fn(async () => undefined);
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), askLemma: 'batang' })),
      removeFreshComment,
    });
    const uc = withAnswerAsk(repo, answerAsk);
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'pohon tinggi',
        asAnswer: true,
      }),
    ).rejects.toThrow('makna gagal');
    expect(removeFreshComment).toHaveBeenCalledWith('01JINYECOMMENT000000000001');
  });

  it('menolak body terlalu panjang, foto terlalu banyak, body kosong, parent hilang', async () => {
    const uc = new CreateJinyeCommentUseCase(
      emptyRepo(),
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, body: 'x'.repeat(501) }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'foto',
        images: Array.from({ length: 5 }, (_, i) => ({
          url: `https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/f${i}.jpg`,
          providerFileId: `assets/jinye/f${i}.jpg`,
          publicUrl: null,
          contentWarnings: [],
        })),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, body: '   ' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'balas',
        parentId: '01MISSINGPARENT00000000001',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('stiker tanpa repo ditolak; findUsableByUser dipakai bila ada', async () => {
    const noRepo = new CreateJinyeCommentUseCase(
      emptyRepo(),
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      noRepo.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: '',
        stickerId: 'cheer',
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const stickerRepo = {
      findUsableByUser: vi.fn(async () => ({
        id: 'cheer',
        imageUrl: 'https://cdn.example/cheer.png',
        playOnce: false,
      })),
      findActiveById: vi.fn(),
    };
    const repo = emptyRepo({
      createComment: vi.fn(async () => makeComment({ body: '', stickerId: 'cheer' })),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      stickerRepo as never,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      stickerId: 'cheer',
    });
    expect(stickerRepo.findUsableByUser).toHaveBeenCalledWith('cheer', ACTOR);
    expect(stickerRepo.findActiveById).not.toHaveBeenCalled();

    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        stickerId: 'cheer',
        images: [
          {
            url: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/a.jpg',
            providerFileId: 'assets/jinye/a.jpg',
            publicUrl: null,
            contentWarnings: [],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('blocklist menyimpan body_original; userBlocks dipanggil', async () => {
    vi.mocked(applyBlocklistFilter).mockReturnValueOnce('***');
    const userBlocks = { isBlockedEitherWay: vi.fn(async () => false) };
    const createComment = vi.fn(async () => makeComment({ body: '***' }));
    const repo = emptyRepo({
      findById: vi.fn(async () => ({
        ...makeJinye(),
        userId: '01OWNERJINYE0000000000000',
      })),
      createComment,
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => ['kasar']) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      userBlocks,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: ACTOR,
      body: 'kasar',
    });
    expect(userBlocks.isBlockedEitherWay).toHaveBeenCalled();
    expect(createComment).toHaveBeenCalledWith(
      expect.objectContaining({ body: '***', bodyOriginal: 'kasar' }),
    );
  });

  it('as_answer tanpa answerAsk ditolak', async () => {
    const repo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), askLemma: 'batang' })),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({
        jinyeId: JINYE_ID,
        userId: ACTOR,
        body: 'pohon',
        asAnswer: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('owner komen sendiri: tidak kirim notif', async () => {
    const inbox = { execute: vi.fn(async () => undefined) };
    const uc = new CreateJinyeCommentUseCase(
      emptyRepo(),
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      inbox as never,
    );
    await uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, body: 'diri' });
    expect(inbox.execute).not.toHaveBeenCalled();
  });

  it('notif: fallback nama, snippet panjang, foto/stiker, inbox atau push saja, catch error', async () => {
    const OWNER = '01OWNERJINYE0000000000000';
    const long = 'kata '.repeat(30);
    const inbox = { execute: vi.fn(async () => undefined) };
    const notify = { execute: vi.fn(async () => undefined) };
    const repo = emptyRepo({
      findById: vi.fn(async () => ({
        ...makeJinye(),
        userId: OWNER,
        body: long,
      })),
      createComment: vi.fn(async () =>
        makeComment({ userId: '01COMMENTER00000000000000', body: long }),
      ),
    });
    const uc = new CreateJinyeCommentUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      { findById: vi.fn(async () => null) } as never,
      inbox as never,
      notify as never,
    );
    await uc.execute({
      jinyeId: JINYE_ID,
      userId: '01COMMENTER00000000000000',
      body: long,
    });
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining('Seseorang juga membalas'),
      }),
    );

    const inboxOnly = { execute: vi.fn(async () => undefined) };
    const photoRepo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER, body: '' })),
      createComment: vi.fn(async () =>
        makeComment({
          userId: '01COMMENTER00000000000000',
          body: '',
          images: [
            {
              url: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/a.jpg',
              providerFileId: 'assets/jinye/a.jpg',
              publicUrl: null,
              contentWarnings: [],
            },
          ],
        }),
      ),
    });
    const photoUc = new CreateJinyeCommentUseCase(
      photoRepo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      {
        findById: vi.fn(async () => ({ displayName: '  ', username: 'citra' })),
      } as never,
      inboxOnly as never,
    );
    await photoUc.execute({
      jinyeId: JINYE_ID,
      userId: '01COMMENTER00000000000000',
      body: 'dengan foto',
      images: [
        {
          url: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/a.jpg',
          providerFileId: 'assets/jinye/a.jpg',
          publicUrl: null,
          contentWarnings: [],
        },
      ],
    });
    expect(inboxOnly.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining('citra juga membalas di "Jinye": Foto'),
      }),
    );

    const notifyOnly = { execute: vi.fn(async () => undefined) };
    const stickerRepo = {
      findActiveById: vi.fn(async () => ({
        id: 'cheer',
        imageUrl: 'https://cdn.example/cheer.png',
        playOnce: false,
      })),
    };
    const stickerCommentRepo = emptyRepo({
      findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
      createComment: vi.fn(async () =>
        makeComment({
          userId: '01COMMENTER00000000000000',
          body: '',
          stickerId: 'cheer',
        }),
      ),
    });
    const stickerUc = new CreateJinyeCommentUseCase(
      stickerCommentRepo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      notifyOnly as never,
      stickerRepo as never,
    );
    await stickerUc.execute({
      jinyeId: JINYE_ID,
      userId: '01COMMENTER00000000000000',
      body: '',
      stickerId: 'cheer',
    });
    expect(notifyOnly.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining('mengirim stiker'),
      }),
    );

    const throwingInbox = {
      execute: vi.fn(async () => {
        throw new Error('inbox down');
      }),
    };
    const throwUc = new CreateJinyeCommentUseCase(
      emptyRepo({
        findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
      }),
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      throwingInbox as never,
    );
    await expect(
      throwUc.execute({
        jinyeId: JINYE_ID,
        userId: '01COMMENTER00000000000000',
        body: 'tetap sukses',
      }),
    ).resolves.toBeTruthy();

    const throwingNotify = {
      execute: vi.fn(async () => {
        throw 'notify down';
      }),
    };
    const throwNotifyUc = new CreateJinyeCommentUseCase(
      emptyRepo({
        findById: vi.fn(async () => ({ ...makeJinye(), userId: OWNER })),
        createComment: vi.fn(async () =>
          makeComment({ userId: '01COMMENTER00000000000000', body: '' }),
        ),
      }),
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      throwingNotify as never,
    );
    await expect(
      throwNotifyUc.execute({
        jinyeId: JINYE_ID,
        userId: '01COMMENTER00000000000000',
        body: 'x',
      }),
    ).resolves.toBeTruthy();
  });

});
