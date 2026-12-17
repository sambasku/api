import { describe, expect, it, vi } from 'vitest';
import { CreateJinyeUseCase } from '../../application/use-cases/create-jinye.use-case';
import { UpdateJinyeUseCase } from '../../application/use-cases/update-jinye.use-case';
import { QuoteJinyeUseCase } from '../../application/use-cases/quote-jinye.use-case';
import { RepostJinyeUseCase } from '../../application/use-cases/repost-jinye.use-case';
import { DeleteJinyeUseCase } from '../../application/use-cases/delete-jinye.use-case';
import { ArchiveJinyeUseCase } from '../../application/use-cases/archive-jinye.use-case';
import { TakedownJinyeUseCase } from '../../application/use-cases/takedown-jinye.use-case';
import { UnarchiveJinyeUseCase } from '../../application/use-cases/unarchive-jinye.use-case';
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
const OTHER = '01OTHERJINYE0000000000000';
const JINYE_ID = '01JINYE0000000000000000001';
const ORIG_ID = '01JINYEORIG000000000000001';

function makeJinye(overrides: Partial<Jinye> = {}): Jinye {
  return {
    id: JINYE_ID,
    userId: ACTOR,
    username: 'aji',
    displayName: 'Aji',
    avatarUrl: null,
    userRole: null,
    sponsorTier: null,
    displayedRoleBadge: null,
    body: 'halo #gawai',
    bodyOriginal: null,
    images: [],
    audio: null,
    repostOfId: null,
    quoteBody: null,
    status: 'published',
    publishedCommentCount: 0,
    repostCount: 0,
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    updatedAt: null,
    isEdited: false,
    canvasColor: null,
    textColor: null,
    ...overrides,
  };
}

function repo(partial: Partial<JinyeRepository> = {}): JinyeRepository {
  return {
    findLatestCreatedAtByUser: vi.fn(async () => null),
    findLatestQuotaConsumingCreatedAtByUser: vi.fn(async () => null),
    purgeViewsForAuthorExcept: vi.fn(async () => 0),
    markLemmaLinksStale: vi.fn(async () => 0),
    adjustRepostCount: vi.fn(async () => undefined),
    findPlainRepostByUser: vi.fn(async () => null),
    clearPinnedIf: vi.fn(async () => undefined),
    ...partial,
  } as JinyeRepository;
}

const audit = { record: vi.fn(async () => undefined) } as never;
const blocklist = { listAllActiveWords: vi.fn(async () => []) };

function hashtags() {
  return {
    indexHashtags: vi.fn(async () => undefined),
    clearHashtagsForSource: vi.fn(async () => undefined),
  };
}

describe('Jinye hashtag index', () => {
  it('create dengan #gawai memanggil index setelah persist', async () => {
    const created = makeJinye();
    const r = repo({ create: vi.fn(async () => created) });
    const index = hashtags();
    await new CreateJinyeUseCase(
      r,
      audit,
      blocklist,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      index,
    ).execute({ userId: ACTOR, body: 'halo #gawai' });

    expect(r.create).toHaveBeenCalled();
    expect(index.indexHashtags).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: created.id,
      authorId: created.userId,
      body: 'halo #gawai',
      createdAt: created.createdAt,
    });
    expect(index.clearHashtagsForSource).not.toHaveBeenCalled();
  });

  it('update mengindeks body tersimpan', async () => {
    const updated = makeJinye({
      body: 'edit #gawai',
      updatedAt: new Date('2026-12-18T01:00:00.000Z'),
      isEdited: true,
    });
    const r = repo({
      findById: vi.fn(async () => makeJinye({ body: 'lama' })),
      updateBody: vi.fn(async () => updated),
    });
    const index = hashtags();
    await new UpdateJinyeUseCase(
      r,
      audit,
      blocklist,
      undefined,
      undefined,
      index,
    ).execute({ id: JINYE_ID, userId: ACTOR, body: 'edit #gawai' });

    expect(index.indexHashtags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'jinye',
        sourceId: updated.id,
        body: 'edit #gawai',
        createdAt: updated.createdAt,
      }),
    );
  });

  it('quote mengindeks quote body, bukan body OP', async () => {
    const created = makeJinye({
      id: '01QUOTE00000000000000000001',
      userId: OTHER,
      body: '',
      repostOfId: ORIG_ID,
      quoteBody: 'lihat #gawai',
    });
    const r = repo({
      findById: vi.fn(async () =>
        makeJinye({ id: ORIG_ID, body: 'op #lain' }),
      ),
      create: vi.fn(async () => created),
    });
    const index = hashtags();
    await new QuoteJinyeUseCase(
      r,
      audit,
      blocklist,
      undefined,
      undefined,
      undefined,
      index,
    ).execute({
      jinyeId: ORIG_ID,
      userId: OTHER,
      quoteBody: 'lihat #gawai',
    });

    expect(index.indexHashtags).toHaveBeenCalledTimes(1);
    expect(index.indexHashtags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceId: created.id,
        authorId: OTHER,
        body: 'lihat #gawai',
      }),
    );
  });

  it('repost polos tidak mengindeks tag OP', async () => {
    const created = makeJinye({
      id: '01REPOST0000000000000000001',
      userId: OTHER,
      body: '',
      repostOfId: ORIG_ID,
      quoteBody: null,
    });
    const r = repo({
      findById: vi.fn(async () =>
        makeJinye({ id: ORIG_ID, userId: ACTOR, body: 'op #gawai' }),
      ),
      create: vi.fn(async () => created),
    });
    const index = hashtags();
    await new RepostJinyeUseCase(r, audit, undefined, undefined, index).execute({
      jinyeId: ORIG_ID,
      userId: OTHER,
    });

    expect(r.create).toHaveBeenCalled();
    expect(index.indexHashtags).not.toHaveBeenCalled();
    expect(index.clearHashtagsForSource).not.toHaveBeenCalled();
  });

  it('soft-delete memanggil clear', async () => {
    const r = repo({
      findById: vi.fn(async () => makeJinye()),
      markDeletedByAuthor: vi.fn(async () => true),
    });
    const index = hashtags();
    await new DeleteJinyeUseCase(
      r,
      audit,
      undefined,
      undefined,
      undefined,
      index,
    ).execute({ id: JINYE_ID, userId: ACTOR });

    expect(index.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });
    expect(index.indexHashtags).not.toHaveBeenCalled();
  });

  it('archive dan takedown memanggil clear', async () => {
    const archived = makeJinye({ status: 'archived' });
    const archiveRepo = repo({
      findById: vi.fn(async () => makeJinye()),
      setStatus: vi.fn(async () => archived),
    });
    const archiveIndex = hashtags();
    await new ArchiveJinyeUseCase(
      archiveRepo,
      audit,
      undefined,
      undefined,
      undefined,
      archiveIndex,
    ).execute({ id: JINYE_ID, userId: ACTOR });
    expect(archiveIndex.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });

    const taken = makeJinye({ status: 'taken_down' });
    const takedownRepo = repo({
      takedown: vi.fn(async () => taken),
    });
    const takedownIndex = hashtags();
    await new TakedownJinyeUseCase(
      takedownRepo,
      audit,
      undefined,
      undefined,
      takedownIndex,
    ).execute({ id: JINYE_ID, actorId: ACTOR });
    expect(takedownIndex.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });
  });

  it('delete retry setelah clear gagal tetap menghapus tag', async () => {
    let deleted = false;
    const r = repo({
      findById: vi.fn(async () =>
        makeJinye({
          status: deleted ? 'deleted_by_author' : 'published',
        }),
      ),
      markDeletedByAuthor: vi.fn(async () => {
        if (deleted) return false;
        deleted = true;
        return true;
      }),
    });
    const index = hashtags();
    index.clearHashtagsForSource
      .mockRejectedValueOnce(new Error('clear failed'))
      .mockResolvedValueOnce(undefined);
    const localAudit = { record: vi.fn(async () => undefined) };
    const uc = new DeleteJinyeUseCase(
      r,
      localAudit as never,
      undefined,
      undefined,
      undefined,
      index,
    );

    await expect(
      uc.execute({ id: JINYE_ID, userId: ACTOR }),
    ).rejects.toThrow('clear failed');
    expect(index.clearHashtagsForSource).toHaveBeenCalledTimes(1);

    await uc.execute({ id: JINYE_ID, userId: ACTOR });
    expect(index.clearHashtagsForSource).toHaveBeenCalledTimes(2);
    expect(index.clearHashtagsForSource).toHaveBeenLastCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });
    expect(localAudit.record).toHaveBeenCalledTimes(1);
  });

  it('delete pada baris yang sudah dihapus tetap clear (idempoten)', async () => {
    const r = repo({
      findById: vi.fn(async () =>
        makeJinye({ status: 'deleted_by_author' }),
      ),
      markDeletedByAuthor: vi.fn(async () => false),
    });
    const index = hashtags();
    await new DeleteJinyeUseCase(
      r,
      audit,
      undefined,
      undefined,
      undefined,
      index,
    ).execute({ id: JINYE_ID, userId: ACTOR });

    expect(r.markDeletedByAuthor).not.toHaveBeenCalled();
    expect(index.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });
  });

  it('takedown retry saat sudah taken_down tetap clear', async () => {
    const taken = makeJinye({ status: 'taken_down' });
    const r = repo({
      takedown: vi.fn(async () => null),
      findById: vi.fn(async () => taken),
    });
    const index = hashtags();
    const localAudit = { record: vi.fn(async () => undefined) };
    const out = await new TakedownJinyeUseCase(
      r,
      localAudit as never,
      undefined,
      undefined,
      index,
    ).execute({ id: JINYE_ID, actorId: ACTOR });

    expect(out).toBe(taken);
    expect(index.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'jinye',
      sourceId: JINYE_ID,
    });
    expect(localAudit.record).not.toHaveBeenCalled();
  });

  it('unarchive mengindeks ulang teks yang kembali tayang', async () => {
    const published = makeJinye({ body: 'balik #gawai', status: 'published' });
    const r = repo({
      findById: vi.fn(async () => makeJinye({ status: 'archived' })),
      setStatus: vi.fn(async () => published),
    });
    const index = hashtags();
    await new UnarchiveJinyeUseCase(r, audit, index).execute({
      id: JINYE_ID,
      userId: ACTOR,
    });
    expect(index.indexHashtags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'jinye',
        sourceId: JINYE_ID,
        body: 'balik #gawai',
      }),
    );
  });
});
