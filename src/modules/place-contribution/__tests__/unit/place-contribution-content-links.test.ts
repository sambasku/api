import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import type { CreatePlaceUseCase, UpdatePlaceUseCase } from '@/modules/place/application/use-cases/place.use-cases';
import type { Place } from '@/modules/place/domain/entities/place.entity';
import type { PlaceRepository } from '@/modules/place/domain/repositories/place.repository';
import type { PlaceCategoryRepository } from '@/modules/place-category/domain/repositories/place-category.repository';
import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { PlaceContributionUseCases } from '../../application/place-contribution.use-cases';
import type {
  ContributionPayload,
  PlaceContribution,
  PlaceContributionRepositoryImpl,
} from '../../infrastructure/place-contribution.repository.impl';
import { mapSubmitContributionBodyToPayload } from '../../presentation/v1/place-contribution.controller';
import { submitContributionBodySchema } from '../../presentation/v1/place-contribution.validator';

const USER = '01USER00000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const PLACE_ID = '01PLACE000000000000000001';

function basePayload(overrides: Partial<ContributionPayload> = {}): ContributionPayload {
  return {
    slug: 'test-wisata',
    name: 'Wisata Test',
    category: 'wisata-alam',
    type: 'alam',
    lat: null,
    lng: null,
    mapsUrl: null,
    shortDescription: 'Deskripsi',
    regionId: null,
    villageId: null,
    hours: null,
    contact: null,
    images: [],
    ...overrides,
  };
}

function publishedPlace(overrides: Partial<Place> = {}): Place {
  return {
    id: PLACE_ID,
    slug: 'test-wisata',
    name: 'Wisata Test',
    category: 'wisata-alam',
    type: 'alam',
    lat: null,
    lng: null,
    mapsUrl: null,
    shortDescription: 'Deskripsi',
    regionId: null,
    villageId: null,
    hours: null,
    contact: null,
    status: 'published',
    authorId: USER,
    images: [],
    related: [],
    alternativeNames: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as Place;
}

function pendingContrib(
  payload: ContributionPayload,
  placeId: string | null = null,
): PlaceContribution {
  return {
    id: CONTRIB_ID,
    userId: USER,
    placeId,
    baseUpdatedAt: placeId ? new Date(1_700_000_000_000) : null,
    payload,
    status: 'pending',
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    reviewedAt: null,
  };
}

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeUseCases(
  contrib: Partial<PlaceContributionRepositoryImpl>,
  places: Partial<PlaceRepository>,
  createPlace: Partial<CreatePlaceUseCase>,
  updatePlace: Partial<UpdatePlaceUseCase>,
  replace: ReplaceContentLinksUseCase,
) {
  const categories = {
    findById: vi.fn(async () => ({ id: 'wisata-alam', status: 'published' })),
  } as unknown as PlaceCategoryRepository;
  const regions = {} as RegionRepository;
  const users = {
    findById: vi.fn(async () => ({ displayName: 'Ani', username: 'ani' })),
  } as unknown as UserRepository;
  return new PlaceContributionUseCases(
    {
      findById: vi.fn(),
      setStatus: vi.fn(async () => undefined),
      ...contrib,
    } as unknown as PlaceContributionRepositoryImpl,
    {
      findById: vi.fn(),
      findBySlugAny: vi.fn(),
      existingSlugs: vi.fn(async () => new Set<string>()),
      appendImages: vi.fn(async () => undefined),
      ...places,
    } as unknown as PlaceRepository,
    categories,
    regions,
    users,
    {
      execute: vi.fn(async () => publishedPlace()),
      ...createPlace,
    } as unknown as CreatePlaceUseCase,
    {
      execute: vi.fn(async () => publishedPlace()),
      ...updatePlace,
    } as unknown as UpdatePlaceUseCase,
    undefined,
    undefined,
    undefined,
    undefined,
    replace,
  );
}

describe('PlaceContributionUseCases.approve content_links', () => {
  it('approve new dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const payload = basePayload({
      related: [{ kind: 'word', slug: 'makan' }],
    });
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(payload)) },
      {},
      { execute: vi.fn(async () => publishedPlace({ id: PLACE_ID })) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'place', id: PLACE_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve edit tanpa related tidak panggil replace', async () => {
    const replace = makeReplace();
    const payload = basePayload();
    const place = publishedPlace({ updatedAt: new Date(1_700_000_000_000) });
    const uc = makeUseCases(
      {
        findById: vi.fn(async () => pendingContrib(payload, PLACE_ID)),
      },
      {
        findById: vi.fn(async () => place),
      },
      {},
      { execute: vi.fn(async () => place) },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve edit related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const payload = basePayload({ related: [] });
    const place = publishedPlace({ updatedAt: new Date(1_700_000_000_000) });
    const uc = makeUseCases(
      {
        findById: vi.fn(async () => pendingContrib(payload, PLACE_ID)),
      },
      {
        findById: vi.fn(async () => place),
      },
      {},
      { execute: vi.fn(async () => place) },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'place', id: PLACE_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe('submitContributionBodySchema related', () => {
  it('body tanpa related tidak menambah default []', () => {
    const parsed = submitContributionBodySchema.parse({
      slug: 'foo-bar',
      name: 'Foo',
      category: 'wisata-alam',
    });
    expect(parsed.related).toBeUndefined();
  });

  it('body dengan related [] mempertahankan array kosong', () => {
    const parsed = submitContributionBodySchema.parse({
      slug: 'foo-bar',
      name: 'Foo',
      category: 'wisata-alam',
      related: [],
    });
    expect(parsed.related).toEqual([]);
  });

  it('body dengan related non-empty mempertahankan isi', () => {
    const parsed = submitContributionBodySchema.parse({
      slug: 'foo-bar',
      name: 'Foo',
      category: 'wisata-alam',
      related: [{ kind: 'word', slug: 'makan' }],
    });
    expect(parsed.related).toEqual([{ kind: 'word', slug: 'makan' }]);
  });
});

describe('mapSubmitContributionBodyToPayload related', () => {
  const minimalWire = {
    slug: 'foo-bar',
    name: 'Foo',
    category: 'wisata-alam',
  } as const;

  it('omit related saat key tidak ada di body ter-parse', () => {
    const body = submitContributionBodySchema.parse(minimalWire);
    const payload = mapSubmitContributionBodyToPayload(body);
    expect('related' in payload).toBe(false);
  });

  it('memetakan related [] ketika key ada', () => {
    const body = submitContributionBodySchema.parse({
      ...minimalWire,
      related: [],
    });
    const payload = mapSubmitContributionBodyToPayload(body);
    expect(payload).toEqual(expect.objectContaining({ related: [] }));
  });
});

describe('PlaceContributionUseCases.submit related omit', () => {
  it('submit tanpa key related menyimpan payload tanpa related', async () => {
    const create = vi.fn(async (input: { payload: ContributionPayload }) =>
      pendingContrib(input.payload),
    );
    const replace = makeReplace();
    const uc = makeUseCases(
      {
        countPending: vi.fn(async () => 0),
        create,
        findById: vi.fn(),
      },
      {},
      {},
      {},
      replace,
    );

    await uc.submit(USER, null, basePayload());

    const stored = (
      create.mock.calls[0] as unknown as [{ payload: ContributionPayload }]
    )[0].payload;
    expect(stored.related).toBeUndefined();
    expect(stored.related).not.toEqual([]);
  });
});

describe('applyRelatedFromContribution integration', () => {
  it('approve new memanggil applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const payload = basePayload({
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
    });
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(payload)) },
      {},
      { execute: vi.fn(async () => publishedPlace()) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: 'place',
      anchorId: PLACE_ID,
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
      createdBy: USER,
    });
    applySpy.mockRestore();
  });
});