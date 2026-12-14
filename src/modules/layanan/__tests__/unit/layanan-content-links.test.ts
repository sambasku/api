import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ContentLinkRef } from '@/modules/content-link/domain/content-link';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';
import type { AssertSelectableLayananCategoryUseCase } from '@/modules/layanan-category/application/use-cases/layanan-category.use-cases';
import { LayananUseCases } from '../../application/layanan.use-cases';
import type { Layanan, LayananContribution, LayananFields } from '../../domain/layanan';
import { mapLayananFieldsFromBody } from '../../presentation/v1/layanan.controller';
import { submitLayananSchema } from '../../presentation/v1/layanan.validator';

const USER = '01USER00000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const LAYANAN_ID = '01LAYANAN000000000000001';
const NOW = new Date('2026-10-01T00:00:00Z');

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeLayananFields(overrides: Partial<LayananFields> = {}): LayananFields {
  return {
    category: 'pemerintahan',
    name: 'Dinas Test',
    phones: [{ phone: '081234567890', note: null, whatsapp: null }],
    logoUrl: null,
    addressText: null,
    lat: null,
    lng: null,
    mapsUrl: null,
    regionId: 'KEC1',
    villageId: null,
    note: null,
    description: null,
    ...overrides,
  };
}

function pendingContrib(
  kind: 'new' | 'edit',
  related?: ContentLinkRef[],
): LayananContribution {
  const payload = makeLayananFields(
    kind === 'edit' ? { name: 'Dinas Revisi' } : {},
  );
  if (related !== undefined) payload.related = related;
  return {
    id: CONTRIB_ID,
    kind,
    userId: USER,
    username: null,
    layananId: kind === 'edit' ? LAYANAN_ID : null,
    payload,
    status: 'pending',
    resultLayananId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: NOW,
    updatedAt: null,
  };
}

function publishedLayanan(): Layanan {
  return {
    id: LAYANAN_ID,
    slug: 'dinas-test',
    ...makeLayananFields(),
    regionName: 'Pemangkat',
    regionSlug: 'pemangkat',
    villageName: null,
    publishStatus: 'published',
    authorId: USER,
    author: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeRegions(): RegionRepository {
  return {
    findByIdOrSlug: vi.fn(async (ref: string) =>
      ref === 'KEC1' || ref === 'pemangkat'
        ? { id: 'KEC1', type: 'kecamatan', status: 'published' }
        : null,
    ),
  } as unknown as RegionRepository;
}

function makeUseCases(
  repo: Record<string, ReturnType<typeof vi.fn>>,
  replace: ReplaceContentLinksUseCase,
) {
  const activity: RecordActivityEventUseCase = {
    safe: vi.fn(async () => undefined),
  } as unknown as RecordActivityEventUseCase;
  const categories: AssertSelectableLayananCategoryUseCase = {
    execute: vi.fn(async () => undefined),
  } as unknown as AssertSelectableLayananCategoryUseCase;
  return new LayananUseCases(
    repo as never,
    makeRegions(),
    categories,
    activity,
    undefined,
    undefined,
    replace,
  );
}

const minimalWire = {
  category: 'pemerintahan',
  name: 'Dinas Test',
  phones: [{ phone: '081234567890' }],
  region_id: 'KEC1',
} as const;

describe('submitLayananSchema related', () => {
  it('body tanpa related tidak menambah default []', () => {
    const parsed = submitLayananSchema.parse(minimalWire);
    expect(parsed.related).toBeUndefined();
  });

  it('body dengan related [] mempertahankan array kosong', () => {
    const parsed = submitLayananSchema.parse({
      ...minimalWire,
      related: [],
    });
    expect(parsed.related).toEqual([]);
  });

  it('body dengan related non-empty mempertahankan isi', () => {
    const parsed = submitLayananSchema.parse({
      ...minimalWire,
      related: [{ kind: 'word', slug: 'makan' }],
    });
    expect(parsed.related).toEqual([{ kind: 'word', slug: 'makan' }]);
  });
});

describe('mapLayananFieldsFromBody related', () => {
  it('omit related saat key tidak ada di body ter-parse', () => {
    const body = submitLayananSchema.parse(minimalWire);
    const payload = mapLayananFieldsFromBody(body);
    expect('related' in payload).toBe(false);
    expect(payload.related).toBeUndefined();
  });

  it('memetakan related [] ketika key ada', () => {
    const body = submitLayananSchema.parse({
      ...minimalWire,
      related: [],
    });
    expect(mapLayananFieldsFromBody(body).related).toEqual([]);
  });
});

describe('LayananUseCases.submit related omit', () => {
  it('submit tanpa key related menyimpan payload tanpa related', async () => {
    const replace = makeReplace();
    const insertContribution = vi.fn(async () => CONTRIB_ID);
    const uc = makeUseCases(
      {
        countOpenByUser: vi.fn(async () => 0),
        insertContribution,
        findContribution: vi.fn(async () => pendingContrib('new')),
      },
      replace,
    );

    await uc.submit(USER, makeLayananFields(), 'new');

    const stored = (
      insertContribution.mock.calls[0] as unknown as [{ payload: LayananFields }]
    )[0].payload;
    expect(stored.related).toBeUndefined();
    expect(stored.related).not.toEqual([]);
  });
});

describe('LayananUseCases.approve content_links', () => {
  it('approve new tanpa related tidak memanggil replace', async () => {
    const replace = makeReplace();
    const created = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () => pendingContrib('new')),
        existingSlugs: vi.fn(async () => new Set()),
        insert: vi.fn(async () => created),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve new dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const created = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () =>
          pendingContrib('new', [{ kind: 'word', slug: 'makan' }]),
        ),
        existingSlugs: vi.fn(async () => new Set()),
        insert: vi.fn(async () => created),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'layanan', id: LAYANAN_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve edit tanpa related tidak memanggil replace', async () => {
    const replace = makeReplace();
    const before = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () => pendingContrib('edit')),
        findById: vi.fn(async () => before),
        update: vi.fn(async () => undefined),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve edit dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const before = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () =>
          pendingContrib('edit', [{ kind: 'place', slug: 'curug' }]),
        ),
        findById: vi.fn(async () => before),
        update: vi.fn(async () => undefined),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'layanan', id: LAYANAN_ID },
      related: [{ kind: 'place', slug: 'curug' }],
      createdBy: USER,
    });
  });

  it('approve edit related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const before = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () => pendingContrib('edit', [])),
        findById: vi.fn(async () => before),
        update: vi.fn(async () => undefined),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'layanan', id: LAYANAN_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe('applyRelatedFromContribution integration', () => {
  it('approve new memanggil applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const created = publishedLayanan();
    const uc = makeUseCases(
      {
        findContribution: vi.fn(async () =>
          pendingContrib('new', [{ kind: 'article', slug: 'sejarah-sambas' }]),
        ),
        existingSlugs: vi.fn(async () => new Set()),
        insert: vi.fn(async () => created),
        updateContribution: vi.fn(async () => undefined),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: 'layanan',
      anchorId: LAYANAN_ID,
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
      createdBy: USER,
    });
    applySpy.mockRestore();
  });
});