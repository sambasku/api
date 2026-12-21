import { describe, expect, it, vi } from 'vitest';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import { RateLimitedError, ValidationError } from '@/shared/errors/app-error';
import { CreateJinyeUseCase } from '../../application/use-cases/create-jinye.use-case';
import type { JinyeAskLemmaLookup } from '../../application/utils/jinye-ask-lemma-guard';
import type { Jinye } from '../../domain/entities/jinye.entity';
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

const askLemmaLookup: JinyeAskLemmaLookup = {
  findActiveLemmaForCensor: vi.fn(async () => null),
};

function makeJinye(overrides: Partial<Jinye> = {}): Jinye {
  return {
    id: '01JINYE0000000000000000001',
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
    ...overrides,
  };
}

describe('CreateJinyeUseCase', () => {
  it('menolak body kosong tanpa media', async () => {
    const repo: JinyeRepository = {
      create: vi.fn(),
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
    takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(uc.execute({ userId: ACTOR, body: '  ' })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('menolak create kedua dalam 5 menit', async () => {
    const repo: JinyeRepository = {
      create: vi.fn(),
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => new Date()),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => new Date()),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
      takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({ userId: ACTOR, body: 'Halo Sambas' }),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('mengizinkan create lagi setelah 5 menit', async () => {
    const created = makeJinye({ body: 'Halo lagi' });
    const hourAgo = new Date(Date.now() - 6 * 60 * 1000);
    const repo: JinyeRepository = {
      create: vi.fn(async () => created),
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => hourAgo),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => hourAgo),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
      takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    const out = await uc.execute({ userId: ACTOR, body: 'Halo lagi' });
    expect(out.body).toBe('Halo lagi');
    expect(repo.create).toHaveBeenCalled();
  });

  it('mengizinkan voice-only via hasPendingAudio', async () => {
    const created = makeJinye({ body: '' });
    const repo: JinyeRepository = {
      create: vi.fn(async () => created),
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
      takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    const out = await uc.execute({
      userId: ACTOR,
      body: '',
      hasPendingAudio: true,
    });
    expect(out.body).toBe('');
    expect(repo.create).toHaveBeenCalled();
  });

  it('menyimpan teks dan menulis activity', async () => {
    const created = makeJinye({ body: 'Halo Sambas' });
    const repo: JinyeRepository = {
      create: vi.fn(async () => created),
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
      takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const activity = { safe: vi.fn(async () => undefined) };
    const audit = { record: vi.fn(async () => undefined) };
    const uc = new CreateJinyeUseCase(
      repo,
      audit as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      activity,
    );
    const out = await uc.execute({ userId: ACTOR, body: 'Halo Sambas' });
    expect(out.body).toBe('Halo Sambas');
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'jinye_created',
        actorId: ACTOR,
        targetId: created.id,
        payload: 'Halo Sambas',
      }),
    );
  });

  it('foto auto-tayang: publicUrl diisi dari url staging', async () => {
    const create = vi.fn(async (input: { images: { publicUrl: string | null; url: string }[] }) =>
      makeJinye({
        body: '',
        images: input.images.map((i, idx) => ({
          url: i.url,
          providerFileId: `f${idx}`,
          publicUrl: i.publicUrl,
          contentWarnings: [],
        })),
      }),
    );
    const repo: JinyeRepository = {
      create: create as never,
      findById: vi.fn(),
      list: vi.fn(),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      updateBody: vi.fn(),
      listRevisions: vi.fn(),
      markLemmaLinksStale: vi.fn(),
      markCommentLemmaLinksStale: vi.fn(),
      findPlainRepostByUser: vi.fn(),
      adjustRepostCount: vi.fn(),
      markDeletedByAuthor: vi.fn(),
      takedown: vi.fn(),
      setAudio: vi.fn(),
      createComment: vi.fn(),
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
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    const url = 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/jinye/01JINYEPHOTO.jpg';
    await uc.execute({
      userId: ACTOR,
      body: '',
      images: [
        {
          url,
          providerFileId: 'assets/jinye/01JINYEPHOTO.jpg',
          publicUrl: null,
          contentWarnings: [],
        },
      ],
    });
    expect(create).toHaveBeenCalledWith(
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

  it('menolak foto dengan URL di luar penyimpanan kita (cegah SSRF)', async () => {
    const create = vi.fn();
    const repo = {
      create,
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
    } as unknown as JinyeRepository;
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
    );
    await expect(
      uc.execute({
        userId: ACTOR,
        body: '',
        images: [
          {
            url: 'http://169.254.169.254/latest/meta-data',
            providerFileId: 'file1',
            publicUrl: null,
            contentWarnings: [],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(create).not.toHaveBeenCalled();
  });

  it('tanya arti menolak foto dan menulis kalimat feed', async () => {
    const created = makeJinye({ body: 'batang', askLemma: 'batang' });
    const create = vi.fn(async () => created);
    const repo = {
      create,
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const activity = { safe: vi.fn(async () => undefined) };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      activity,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      askLemmaLookup,
    );
    await expect(
      uc.execute({
        userId: ACTOR,
        askLemma: 'batang',
        hasPendingAudio: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await uc.execute({ userId: ACTOR, askLemma: 'batang' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'batang', askLemma: 'batang' }),
    );
    expect(activity.safe).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: 'menanyakan makna batang, bantu jawab',
      }),
    );
    expect(repo.purgeViewsForAuthorExcept).toHaveBeenCalledWith(
      ACTOR,
      created.id,
    );
  });

  it('mention warga → inbox + push jinye_mention (#513)', async () => {
    const MENTIONED = '01MENTIONUSER0000000000001';
    const body = 'Halo @budi di Sambas';
    const created = makeJinye({ body });
    const repo = {
      create: vi.fn(async () => created),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const inbox = { execute: vi.fn(async () => undefined) };
    const notifyUser = { execute: vi.fn(async () => undefined) };
    const userRepo = {
      findById: vi.fn(async () => ({
        id: ACTOR,
        username: 'aji',
        displayName: 'Aji',
      })),
      findMentionableByUsernames: vi.fn(async () => [
        { id: MENTIONED, username: 'budi', displayName: 'Budi' },
      ]),
    };
    const userBlocks = {
      isBlockedEitherWay: vi.fn(async () => false),
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      userRepo as never,
      inbox as never,
      notifyUser as never,
      userBlocks,
    );

    await uc.execute({ userId: ACTOR, body });

    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: MENTIONED,
        type: 'jinye_mention',
        targetKind: 'jinye',
        targetId: created.id,
        actionKind: 'jinye',
        actionValue: created.id,
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: MENTIONED,
        data: expect.objectContaining({ type: 'jinye_mention' }),
      }),
    );
  });

  it('mention skip self dan either-way block (#513)', async () => {
    const BLOCKED = '01BLOCKEDUSER0000000000001';
    const body = 'Hai @aji dan @blocked';
    const created = makeJinye({ body });
    const repo = {
      create: vi.fn(async () => created),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const inbox = { execute: vi.fn(async () => undefined) };
    const notifyUser = { execute: vi.fn(async () => undefined) };
    const userRepo = {
      findById: vi.fn(async () => ({
        id: ACTOR,
        username: 'aji',
        displayName: 'Aji',
      })),
      findMentionableByUsernames: vi.fn(async () => [
        { id: ACTOR, username: 'aji', displayName: 'Aji' },
        { id: BLOCKED, username: 'blocked', displayName: 'Blocked' },
      ]),
    };
    const userBlocks = {
      isBlockedEitherWay: vi.fn(async (_a: string, b: string) => b === BLOCKED),
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      userRepo as never,
      inbox as never,
      notifyUser as never,
      userBlocks,
    );

    await uc.execute({ userId: ACTOR, body });

    expect(inbox.execute).not.toHaveBeenCalled();
    expect(notifyUser.execute).not.toHaveBeenCalled();
    expect(userBlocks.isBlockedEitherWay).toHaveBeenCalledWith(ACTOR, BLOCKED);
  });

  it('ask_lemma tidak kirim mention notify', async () => {
    const created = makeJinye({ body: 'batang', askLemma: 'batang' });
    const repo = {
      create: vi.fn(async () => created),
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const inbox = { execute: vi.fn(async () => undefined) };
    const userRepo = {
      findById: vi.fn(),
      findMentionableByUsernames: vi.fn(),
    };
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      userRepo as never,
      inbox as never,
      undefined,
      undefined,
      undefined,
      askLemmaLookup,
    );

    await uc.execute({ userId: ACTOR, askLemma: 'batang' });
    expect(inbox.execute).not.toHaveBeenCalled();
    expect(userRepo.findMentionableByUsernames).not.toHaveBeenCalled();
  });

  it('ask_lemma tersensor blocklist, askLemma sama dengan body, body_original asli', async () => {
    vi.mocked(applyBlocklistFilter).mockImplementation((text, blocked) => {
      let out = text;
      for (const raw of blocked) {
        const word = raw.trim();
        if (!word) continue;
        const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(
          `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`,
          'giu',
        );
        out = out.replace(re, '***');
      }
      return out;
    });
    const created = makeJinye({ body: '***', askLemma: '***', bodyOriginal: 'bodoh' });
    const create = vi.fn(async () => created);
    const repo = {
      create,
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const uc = new CreateJinyeUseCase(
      repo,
      { record: vi.fn(async () => undefined) } as never,
      { listAllActiveWords: vi.fn(async () => ['bodoh']) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      askLemmaLookup,
    );
    await uc.execute({ userId: ACTOR, askLemma: 'bodoh' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        body: '***',
        askLemma: '***',
        bodyOriginal: 'bodoh',
      }),
    );
  });

  it('ask_lemma published di kamus tetap lolos create', async () => {
    vi.mocked(askLemmaLookup.findActiveLemmaForCensor).mockResolvedValueOnce({
      id: '01WORD0000000000000000001',
      status: 'published',
      usageLabels: [],
    });
    const created = makeJinye({ body: 'makan', askLemma: 'makan' });
    const create = vi.fn(async () => created);
    const repo = {
      create,
      findLatestCreatedAtByUser: vi.fn(async () => null),
      findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
      purgeViewsForAuthorExcept: vi.fn(async () => 0),
    } as unknown as JinyeRepository;
    const uc = new CreateJinyeUseCase(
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
      askLemmaLookup,
    );
    await uc.execute({ userId: ACTOR, askLemma: 'makan' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'makan', askLemma: 'makan' }),
    );
  });
});
