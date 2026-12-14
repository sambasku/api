import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import { UniqueCulinarySlugUseCase } from '@/modules/culinary/application/use-cases/culinary.use-cases';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CulinaryContributionUseCases } from '../../application/culinary-contribution.use-cases';
import type {
  CuisineEditPayload,
  CulinaryContribution,
  NewCuisinePayload,
} from '../../domain/culinary-contribution.entity';
import { toNewCuisine } from '../../presentation/v1/culinary-contribution.controller';
import {
  cuisineEditPayloadRelatedSchema,
  submitNewCuisineBodySchema,
} from '../../presentation/v1/validators/culinary-contribution.validator';

const USER = '01USER00000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const CUISINE_ID = '01CUISINE0000000000000001';

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeContrib(row: CulinaryContribution) {
  return {
    create: vi.fn(),
    findById: vi.fn().mockResolvedValue(row),
    listByUser: vi.fn(),
    list: vi.fn(),
    countPending: vi.fn(),
    pendingLockedFieldsForCuisine: vi.fn(),
    pendingLockedFieldsForUsaha: vi.fn(),
    setStatus: vi.fn(),
    replacePayload: vi.fn(),
    remove: vi.fn(),
  };
}

function makeCulinary(over: Record<string, ReturnType<typeof vi.fn>> = {}) {
  return {
    findCuisineById: vi.fn(),
    findCuisineBySlug: vi.fn(),
    findLinkById: vi.fn(),
    findLinkByPair: vi.fn(),
    createCuisine: vi.fn().mockResolvedValue({ id: CUISINE_ID, name: 'Pengkang' }),
    createLink: vi.fn(),
    updateCuisine: vi.fn(),
    updateLink: vi.fn(),
    categoryRef: vi.fn(),
    existingCuisineSlugs: vi.fn().mockResolvedValue(new Set<string>()),
    ...over,
  };
}

function makeUsahas() {
  return {
    findById: vi.fn(),
    findBySlug: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    existingSlugs: vi.fn().mockResolvedValue(new Set<string>()),
  };
}

function build(
  contrib: ReturnType<typeof makeContrib>,
  culinary: ReturnType<typeof makeCulinary>,
  replace?: ReplaceContentLinksUseCase,
) {
  return new CulinaryContributionUseCases(
    contrib as never,
    culinary as never,
    makeUsahas() as never,
    new UniqueCulinarySlugUseCase(culinary as never),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    replace,
  );
}

function pendingNewCuisine(
  payload: NewCuisinePayload,
): CulinaryContribution {
  return {
    id: CONTRIB_ID,
    kind: 'new_cuisine',
    userId: USER,
    cuisineId: null,
    usahaId: null,
    linkId: null,
    lockedFields: '',
    payload,
    baseUpdatedAt: null,
    status: 'pending',
    resultCuisineId: null,
    resultUsahaId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
    reviewedAt: null,
  };
}

function pendingCuisineEdit(
  payload: CuisineEditPayload,
  cuisineId = CUISINE_ID,
): CulinaryContribution {
  return {
    id: CONTRIB_ID,
    kind: 'cuisine_edit',
    userId: USER,
    cuisineId,
    usahaId: null,
    linkId: null,
    lockedFields: 'description',
    payload,
    baseUpdatedAt: new Date(1_700_000_000_000),
    status: 'pending',
    resultCuisineId: null,
    resultUsahaId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
    reviewedAt: null,
  };
}

describe('submitNewCuisineBodySchema related', () => {
  it('body tanpa related tidak menambah default []', () => {
    const parsed = submitNewCuisineBodySchema.parse({
      kind: 'new_cuisine',
      payload: { name: 'Pengkang' },
    });
    expect(parsed.payload.related).toBeUndefined();
  });

  it('body dengan related [] mempertahankan array kosong', () => {
    const parsed = submitNewCuisineBodySchema.parse({
      kind: 'new_cuisine',
      payload: { name: 'Pengkang', related: [] },
    });
    expect(parsed.payload.related).toEqual([]);
  });

  it('body dengan related non-empty mempertahankan isi', () => {
    const parsed = submitNewCuisineBodySchema.parse({
      kind: 'new_cuisine',
      payload: {
        name: 'Pengkang',
        related: [{ kind: 'word', slug: 'makan' }],
      },
    });
    expect(parsed.payload.related).toEqual([{ kind: 'word', slug: 'makan' }]);
  });
});

describe('cuisineEditPayloadRelatedSchema', () => {
  it('payload tanpa related tidak menambah default []', () => {
    const parsed = cuisineEditPayloadRelatedSchema.parse({ description: 'Baru' });
    expect(parsed.related).toBeUndefined();
  });

  it('payload dengan related [] mempertahankan array kosong', () => {
    const parsed = cuisineEditPayloadRelatedSchema.parse({ related: [] });
    expect(parsed.related).toEqual([]);
  });

  it('payload dengan related non-empty mempertahankan isi', () => {
    const parsed = cuisineEditPayloadRelatedSchema.parse({
      related: [{ kind: 'place', slug: 'curug' }],
    });
    expect(parsed.related).toEqual([{ kind: 'place', slug: 'curug' }]);
  });
});

describe('toNewCuisine related', () => {
  it('omit related saat key tidak ada di body ter-parse', () => {
    const body = submitNewCuisineBodySchema.parse({
      kind: 'new_cuisine',
      payload: { name: 'Pengkang' },
    });
    const payload = toNewCuisine(body.payload);
    expect('related' in payload).toBe(false);
    expect(payload.related).toBeUndefined();
  });

  it('memetakan related [] ketika key ada', () => {
    const body = submitNewCuisineBodySchema.parse({
      kind: 'new_cuisine',
      payload: { name: 'Pengkang', related: [] },
    });
    expect(toNewCuisine(body.payload).related).toEqual([]);
  });
});

describe('CulinaryContributionUseCases.submit related omit', () => {
  it('submit tanpa key related menyimpan payload tanpa related', async () => {
    const contrib = makeContrib(pendingNewCuisine({ name: 'Pengkang' }));
    contrib.create.mockResolvedValue({
      id: 'C1',
      status: 'pending',
      kind: 'new_cuisine',
      payload: { name: 'Pengkang' },
    });
    const uc = build(contrib, makeCulinary());
    await uc.submit(USER, { kind: 'new_cuisine', payload: { name: 'Pengkang' } });
    const stored = contrib.create.mock.calls[0][0].payload as NewCuisinePayload;
    expect(stored.related).toBeUndefined();
    expect(stored.related).not.toEqual([]);
  });
});

describe('CulinaryContributionUseCases.approve content_links', () => {
  it('approve new tanpa related tidak memanggil replace', async () => {
    const replace = makeReplace();
    const row = pendingNewCuisine({ name: 'Pengkang' });
    const contrib = makeContrib(row);
    const culinary = makeCulinary();
    const uc = build(contrib, culinary, replace);
    await uc.approve(CONTRIB_ID);
    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve new dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const row = pendingNewCuisine({
      name: 'Pengkang',
      related: [{ kind: 'word', slug: 'makan' }],
    });
    const contrib = makeContrib(row);
    const culinary = makeCulinary();
    const uc = build(contrib, culinary, replace);
    await uc.approve(CONTRIB_ID);
    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'cuisine', id: CUISINE_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve new_usaha tidak memanggil replace walau payload pun related', async () => {
    const replace = makeReplace();
    const row: CulinaryContribution = {
      ...pendingNewCuisine({ name: 'Warung' }),
      kind: 'new_usaha',
      payload: {
        name: 'Warung',
        related: [{ kind: 'word', slug: 'makan' }],
      } as never,
    };
    const contrib = makeContrib(row);
    const usahas = makeUsahas();
    usahas.create.mockResolvedValue({ id: 'U1', name: 'Warung' });
    const uc = new CulinaryContributionUseCases(
      contrib as never,
      makeCulinary() as never,
      usahas as never,
      new UniqueCulinarySlugUseCase(makeCulinary() as never),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      replace,
    );
    await uc.approve(CONTRIB_ID);
    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve cuisine_edit tanpa related tidak panggil replace', async () => {
    const replace = makeReplace();
    const row = pendingCuisineEdit({ description: 'Baru' });
    const contrib = makeContrib(row);
    const culinary = makeCulinary({
      findCuisineById: vi.fn().mockResolvedValue({
        id: CUISINE_ID,
        name: 'Pengkang',
        updatedAt: new Date(1_600_000_000_000),
      }),
    });
    const uc = build(contrib, culinary, replace);
    await uc.approve(CONTRIB_ID);
    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve cuisine_edit related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const row = pendingCuisineEdit({ related: [] }, CUISINE_ID);
    row.lockedFields = '';
    const contrib = makeContrib(row);
    const culinary = makeCulinary({
      findCuisineById: vi.fn().mockResolvedValue({
        id: CUISINE_ID,
        name: 'Pengkang',
        updatedAt: new Date(1_600_000_000_000),
      }),
    });
    const uc = build(contrib, culinary, replace);
    await uc.approve(CONTRIB_ID);
    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'cuisine', id: CUISINE_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe('applyRelatedFromContribution integration', () => {
  it('approve new memanggil applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const row = pendingNewCuisine({
      name: 'Pengkang',
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
    });
    const contrib = makeContrib(row);
    const uc = build(contrib, makeCulinary(), replace);
    await uc.approve(CONTRIB_ID);
    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: 'cuisine',
      anchorId: CUISINE_ID,
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
      createdBy: USER,
    });
    applySpy.mockRestore();
  });
});

describe('cuisine_edit related-only submit', () => {
  it('hanya related [] sukses tanpa EMPTY_CHANGE', async () => {
    const contrib = makeContrib(pendingCuisineEdit({ related: [] }));
    contrib.create.mockResolvedValue({ id: 'C2', status: 'pending' });
    contrib.pendingLockedFieldsForCuisine.mockResolvedValue([]);
    const culinary = makeCulinary({
      findCuisineById: vi.fn().mockResolvedValue({
        id: CUISINE_ID,
        name: 'Pengkang',
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    });
    const uc = build(contrib, culinary);
    await uc.submitChange(USER, {
      kind: 'cuisine_edit',
      cuisineId: CUISINE_ID,
      payload: { related: [] },
    });
    const stored = contrib.create.mock.calls[0][0].payload as CuisineEditPayload;
    expect(stored.related).toEqual([]);
  });
});