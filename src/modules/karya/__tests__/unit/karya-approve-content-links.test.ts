import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import type { ExcerptContributionPayload, Karya, KaryaContribution } from '../../domain/karya';
import { KaryaUseCases } from '../../application/karya.use-cases';
import type { KaryaRepositoryImpl } from '../../infrastructure/karya.repository.impl';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { ResolveKaryaRelated } from '../../application/resolve-karya-related';

const USER = '01USER00000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const KARYA_ID = '01KARYA000000000000000001';
const EXCERPT_ID = '01EXCERPT0000000000000001';

function baseFieldsPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Lagu Test',
    year: 2024,
    kind: 'music' as const,
    language: null,
    description: null,
    coverUrl: null,
    sambasConnections: [],
    accessLinks: [],
    credits: [{ role: 'Vokal', nameText: 'Ani', kreatorId: null, sortOrder: 0 }],
    musicReleaseType: 'single' as const,
    musicDurationMs: null,
    musicAlbumTitle: null,
    musicIsCover: false,
    filmType: null,
    filmRuntimeMin: null,
    bookType: null,
    ...overrides,
  };
}

function publishedKarya(overrides: Partial<Karya> = {}): Karya {
  return {
    ...baseFieldsPayload({ related: [] }),
    id: KARYA_ID,
    slug: 'lagu-test',
    publishStatus: 'published',
    authorId: USER,
    author: null,
    createdAt: new Date(),
    updatedAt: null,
    ...overrides,
  } as Karya;
}

function pendingContrib(
  kind: 'new' | 'edit',
  payload: Record<string, unknown>,
  karyaId: string | null = kind === 'edit' ? KARYA_ID : null,
): KaryaContribution {
  return {
    id: CONTRIB_ID,
    kind,
    userId: USER,
    username: null,
    karyaId,
    payload: payload as KaryaContribution['payload'],
    status: 'pending',
    resultKaryaId: null,
    resultExcerptId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
  };
}

function excerptPayload(): ExcerptContributionPayload {
  return {
    kind: 'excerpt',
    excerpt: {
      kind: 'lyrics',
      text: 'Ampun ampun\nDari Sambas',
      language: null,
      startLabel: null,
      endLabel: null,
      rightsStatus: 'fair_quote',
      rightsNote: null,
      sourceUrl: null,
    },
  };
}

function pendingExcerptContrib(
  payload: ExcerptContributionPayload = excerptPayload(),
): KaryaContribution {
  return {
    id: CONTRIB_ID,
    kind: 'excerpt',
    userId: USER,
    username: null,
    karyaId: KARYA_ID,
    payload,
    status: 'pending',
    resultKaryaId: null,
    resultExcerptId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
  };
}

function makeRepo(overrides: Partial<KaryaRepositoryImpl> = {}): KaryaRepositoryImpl {
  return {
    findContribution: vi.fn(),
    updateContribution: vi.fn(async () => undefined),
    insertExcerpt: vi.fn(async () => EXCERPT_ID),
    findById: vi.fn(async () => publishedKarya()),
    update: vi.fn(async () => undefined),
    existingSlugs: vi.fn(async () => new Set<string>()),
    insert: vi.fn(async (input) =>
      publishedKarya({ ...input, id: KARYA_ID, slug: input.slug ?? 'lagu-test' }),
    ),
    ...overrides,
  } as unknown as KaryaRepositoryImpl;
}

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeUseCases(repo: KaryaRepositoryImpl, replace: ReplaceContentLinksUseCase) {
  const activity = { safe: vi.fn(async () => undefined) } as unknown as RecordActivityEventUseCase;
  const related = { resolve: vi.fn(async () => []) } as unknown as ResolveKaryaRelated;
  return new KaryaUseCases(repo, activity, related, undefined, undefined, replace);
}

describe('KaryaUseCases.approve content_links', () => {
  it('approve new dengan related menulis content_links', async () => {
    const replace = makeReplace();
    const payload = baseFieldsPayload({
      related: [{ kind: 'word', slug: 'makan' }],
    });
    const repo = makeRepo({
      findContribution: vi.fn(async () => pendingContrib('new', payload)),
    });
    const uc = makeUseCases(repo, replace);

    await uc.approve(CONTRIB_ID);

    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ related: [] }),
    );
    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'karya', id: KARYA_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve edit tanpa related tidak panggil replace', async () => {
    const replace = makeReplace();
    const payload = baseFieldsPayload();
    const repo = makeRepo({
      findContribution: vi.fn(async () => pendingContrib('edit', payload)),
    });
    const uc = makeUseCases(repo, replace);

    await uc.approve(CONTRIB_ID);

    expect(repo.update).toHaveBeenCalledWith(KARYA_ID, expect.objectContaining({ related: [] }));
    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve edit related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const payload = baseFieldsPayload({ related: [] });
    const repo = makeRepo({
      findContribution: vi.fn(async () => pendingContrib('edit', payload)),
    });
    const uc = makeUseCases(repo, replace);

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'karya', id: KARYA_ID },
      related: [],
      createdBy: USER,
    });
  });

  it('approve excerpt tidak memanggil replace atau applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const repo = makeRepo({
      findContribution: vi.fn(async () => pendingExcerptContrib()),
    });
    const uc = makeUseCases(repo, replace);

    await uc.approve(CONTRIB_ID);

    expect(repo.insertExcerpt).toHaveBeenCalledWith(
      KARYA_ID,
      excerptPayload().excerpt,
      USER,
    );
    expect(replace.execute).not.toHaveBeenCalled();
    expect(applySpy).not.toHaveBeenCalled();
    applySpy.mockRestore();
  });
});

const editWirePayload = {
  title: 'Lagu Test',
  kind: 'music' as const,
  credits: [{ role: 'vocal', name_text: 'Ani' }],
};

describe('KaryaUseCases submit/resubmit related omit', () => {
  it('submit edit tanpa key related menyimpan related undefined', async () => {
    const insertContribution = vi.fn(async () => CONTRIB_ID);
    const storedPayload = baseFieldsPayload();
    const repo = makeRepo({
      countOpenByUser: vi.fn(async () => 0),
      insertContribution,
      findContribution: vi.fn(async () =>
        pendingContrib('edit', storedPayload as Record<string, unknown>),
      ),
    });
    const uc = makeUseCases(repo, makeReplace());

    await uc.submit(USER, 'edit', editWirePayload, KARYA_ID);

    const insertArg = (
      insertContribution.mock.calls[0] as unknown as [{ payload: Record<string, unknown> }]
    )[0];
    expect(insertArg.payload.related).toBeUndefined();
    expect(insertArg.payload.related).not.toEqual([]);
  });

  it('resubmit edit tanpa key related menyimpan related undefined', async () => {
    const updateContribution = vi.fn(async () => undefined);
    const needsRevision: KaryaContribution = {
      ...pendingContrib('edit', baseFieldsPayload() as Record<string, unknown>),
      status: 'needs_revision',
    };
    const repo = makeRepo({
      findContribution: vi.fn(async () => needsRevision),
      updateContribution,
    });
    const uc = makeUseCases(repo, makeReplace());

    await uc.resubmit(CONTRIB_ID, USER, editWirePayload);

    const updateArg = (
      updateContribution.mock.calls[0] as unknown as [
        unknown,
        { payload: Record<string, unknown> },
      ]
    )[1];
    expect(updateArg.payload.related).toBeUndefined();
    expect(updateArg.payload.related).not.toEqual([]);
  });
});