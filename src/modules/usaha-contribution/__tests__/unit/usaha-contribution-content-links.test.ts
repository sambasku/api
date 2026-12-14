import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import { UniqueUsahaSlugUseCase } from '@/modules/usaha/application/use-cases/usaha.use-cases';
import { UsahaContributionUseCases } from '../../application/usaha-contribution.use-cases';
import type { NewUsahaPayload, ProfilePayload } from '../../domain/usaha-contribution.entity';
import {
  mapSuggestEditBodyToProfilePayload,
  toNewPayload,
} from '../../presentation/v1/usaha-contribution.controller';
import {
  submitSuggestEditBodySchema,
  submitUsahaContributionBodySchema,
} from '../../presentation/v1/validators/usaha-contribution.validator';

const USER = '01USER00000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const USAHA_ID = '01USAHA000000000000000001';
const NOW = new Date('2026-10-01T00:00:00Z');

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeRegions() {
  return {
    findByIdOrSlug: vi.fn(async (ref: string) =>
      ref === 'KEC1' || ref === 'pemangkat'
        ? { id: 'KEC1', type: 'kecamatan', status: 'published' }
        : { id: ref, type: 'desa', status: 'published', parentId: 'KEC1' },
    ),
  };
}

function makeUseCases(
  contrib: Record<string, ReturnType<typeof vi.fn>>,
  usaha: Record<string, ReturnType<typeof vi.fn>>,
  createUc: Record<string, ReturnType<typeof vi.fn>>,
  replace: ReplaceContentLinksUseCase,
) {
  return new UsahaContributionUseCases(
    contrib as never,
    usaha as never,
    makeRegions() as never,
    createUc as never,
    new UniqueUsahaSlugUseCase(usaha as never),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    replace,
  );
}

function pendingNew(related?: NewUsahaPayload['related']) {
  const payload: NewUsahaPayload = {
    name: 'Usaha Baru',
    regionId: 'KEC1',
  };
  if (related !== undefined) payload.related = related;
  return {
    id: CONTRIB_ID,
    kind: 'new' as const,
    userId: USER,
    usahaId: null,
    itemId: null,
    lockedFields: '',
    payload,
    status: 'pending' as const,
    wantsClaim: false,
    baseUpdatedAt: null,
    createdAt: NOW,
  };
}

function pendingProfile(payload: ProfilePayload) {
  return {
    id: CONTRIB_ID,
    kind: 'profile' as const,
    userId: USER,
    usahaId: USAHA_ID,
    itemId: null,
    lockedFields: 'phone',
    payload,
    status: 'pending' as const,
    wantsClaim: false,
    baseUpdatedAt: NOW,
    createdAt: NOW,
  };
}

const minimalNewWire = {
  name: 'Warung Test',
  region_id: 'KEC1',
} as const;

describe('submitUsahaContributionBodySchema related', () => {
  it('body tanpa related tidak menambah default []', () => {
    const parsed = submitUsahaContributionBodySchema.parse(minimalNewWire);
    expect(parsed.related).toBeUndefined();
  });

  it('body dengan related [] mempertahankan array kosong', () => {
    const parsed = submitUsahaContributionBodySchema.parse({
      ...minimalNewWire,
      related: [],
    });
    expect(parsed.related).toEqual([]);
  });

  it('body dengan related non-empty mempertahankan isi', () => {
    const parsed = submitUsahaContributionBodySchema.parse({
      ...minimalNewWire,
      related: [{ kind: 'word', slug: 'makan' }],
    });
    expect(parsed.related).toEqual([{ kind: 'word', slug: 'makan' }]);
  });
});

describe('submitSuggestEditBodySchema related', () => {
  const minimalSuggest = { usaha_slug: 'warung-kopi', phone: '0812' };

  it('body tanpa related tidak menambah default []', () => {
    const parsed = submitSuggestEditBodySchema.parse(minimalSuggest);
    expect(parsed.related).toBeUndefined();
  });

  it('body dengan related [] mempertahankan array kosong', () => {
    const parsed = submitSuggestEditBodySchema.parse({
      ...minimalSuggest,
      related: [],
    });
    expect(parsed.related).toEqual([]);
  });

  it('body dengan related non-empty mempertahankan isi', () => {
    const parsed = submitSuggestEditBodySchema.parse({
      ...minimalSuggest,
      related: [{ kind: 'place', slug: 'curug' }],
    });
    expect(parsed.related).toEqual([{ kind: 'place', slug: 'curug' }]);
  });
});

describe('toNewPayload related', () => {
  it('omit related saat key tidak ada di body ter-parse', () => {
    const body = submitUsahaContributionBodySchema.parse(minimalNewWire);
    const payload = toNewPayload(body);
    expect(payload.related).toBeUndefined();
    expect('related' in payload).toBe(false);
  });

  it('memetakan related [] ketika key ada', () => {
    const body = submitUsahaContributionBodySchema.parse({
      ...minimalNewWire,
      related: [],
    });
    expect(toNewPayload(body).related).toEqual([]);
  });
});

describe('mapSuggestEditBodyToProfilePayload related', () => {
  it('omit related saat key tidak ada', () => {
    const body = submitSuggestEditBodySchema.parse({
      usaha_slug: 'warung-kopi',
      phone: '0812',
    });
    const payload = mapSuggestEditBodyToProfilePayload(body);
    expect(payload.related).toBeUndefined();
  });

  it('memetakan related [] ketika key ada', () => {
    const body = submitSuggestEditBodySchema.parse({
      usaha_slug: 'warung-kopi',
      phone: '0812',
      related: [],
    });
    expect(mapSuggestEditBodyToProfilePayload(body).related).toEqual([]);
  });
});

const PUBLISHED_USAHA = {
  id: USAHA_ID,
  slug: 'warung-kopi',
  name: 'Warung Kopi',
  publishStatus: 'published' as const,
  updatedAt: NOW,
  createdAt: NOW,
};

describe('UsahaContributionUseCases.submitSuggestEdit related only', () => {
  it('hanya related non-empty sukses tanpa EMPTY_CHANGE', async () => {
    const create = vi.fn(async (input: Record<string, unknown>) => ({
      id: CONTRIB_ID,
      status: 'pending',
      ...input,
    }));
    const replace = makeReplace();
    const uc = makeUseCases(
      {
        create,
        countPending: vi.fn(async () => 0),
        findById: vi.fn(),
        pendingLockedFields: vi.fn(async () => []),
      },
      {
        findBySlug: vi.fn(async () => PUBLISHED_USAHA),
        categoryRef: vi.fn(),
      },
      { execute: vi.fn() },
      replace,
    );

    const result = await uc.submitSuggestEdit(USER, {
      slug: 'warung-kopi',
      payload: { related: [{ kind: 'word', slug: 'makan' }] },
    });

    expect(result.status).toBe('pending');
    const stored = (create.mock.calls[0] as [{ payload: ProfilePayload; lockedFields: string }])[0];
    expect(stored.lockedFields).toBe('');
    expect(stored.payload.related).toEqual([{ kind: 'word', slug: 'makan' }]);
  });

  it('hanya related [] sukses tanpa EMPTY_CHANGE', async () => {
    const create = vi.fn(async (input: Record<string, unknown>) => ({
      id: CONTRIB_ID,
      status: 'pending',
      ...input,
    }));
    const replace = makeReplace();
    const uc = makeUseCases(
      {
        create,
        countPending: vi.fn(async () => 0),
        findById: vi.fn(),
        pendingLockedFields: vi.fn(async () => []),
      },
      {
        findBySlug: vi.fn(async () => PUBLISHED_USAHA),
        categoryRef: vi.fn(),
      },
      { execute: vi.fn() },
      replace,
    );

    await uc.submitSuggestEdit(USER, {
      slug: 'warung-kopi',
      payload: { related: [] },
    });

    const stored = (create.mock.calls[0] as [{ payload: ProfilePayload }])[0].payload;
    expect(stored.related).toEqual([]);
  });
});

describe('UsahaContributionUseCases.submit related omit', () => {
  it('submit tanpa key related menyimpan payload tanpa related', async () => {
    const create = vi.fn(async (input: { payload: NewUsahaPayload }) => ({
      id: CONTRIB_ID,
      status: 'pending',
      ...input,
    }));
    const replace = makeReplace();
    const uc = makeUseCases(
      {
        create,
        countPending: vi.fn(async () => 0),
        findById: vi.fn(),
      },
      {
        categoryRef: vi.fn(),
        existingSlugs: vi.fn(async () => new Set()),
      },
      {
        execute: vi.fn(),
      },
      replace,
    );

    await uc.submit(USER, {
      payload: { name: 'Usaha Baru', regionId: 'KEC1' },
      wantsClaim: false,
    });

    const stored = (create.mock.calls[0] as [{ payload: NewUsahaPayload }])[0]
      .payload;
    expect(stored.related).toBeUndefined();
    expect(stored.related).not.toEqual([]);
  });
});

describe('UsahaContributionUseCases.approve content_links', () => {
  it('approve new tanpa related tidak memanggil replace', async () => {
    const replace = makeReplace();
    const createUc = {
      execute: vi.fn(async () => ({
        id: USAHA_ID,
        slug: 'usaha-baru',
        name: 'Usaha Baru',
      })),
    };
    const uc = makeUseCases(
      {
        findById: vi.fn(async () => pendingNew()),
        setStatus: vi.fn(async () => undefined),
      },
      {
        existingSlugs: vi.fn(async () => new Set()),
      },
      createUc,
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve new dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const createUc = {
      execute: vi.fn(async () => ({
        id: USAHA_ID,
        slug: 'usaha-baru',
        name: 'Usaha Baru',
      })),
    };
    const uc = makeUseCases(
      {
        findById: vi.fn(async () =>
          pendingNew([{ kind: 'word', slug: 'makan' }]),
        ),
        setStatus: vi.fn(async () => undefined),
      },
      {
        existingSlugs: vi.fn(async () => new Set()),
      },
      createUc,
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'usaha', id: USAHA_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve profile tanpa related tidak panggil replace', async () => {
    const replace = makeReplace();
    const usaha = {
      findById: vi.fn(async () => ({
        id: USAHA_ID,
        updatedAt: NOW,
        createdAt: NOW,
      })),
      update: vi.fn(async () => undefined),
    };
    const uc = makeUseCases(
      {
        findById: vi.fn(async () => pendingProfile({ phone: '0812' })),
        setStatus: vi.fn(async () => undefined),
      },
      usaha,
      { execute: vi.fn() },
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(replace.execute).not.toHaveBeenCalled();
    expect(usaha.update).toHaveBeenCalledWith({
      id: USAHA_ID,
      phone: '0812',
      whatsapp: '0812',
    });
  });

  it('approve profile dengan related non-empty memanggil replace', async () => {
    const replace = makeReplace();
    const usaha = {
      findById: vi.fn(async () => ({
        id: USAHA_ID,
        updatedAt: NOW,
        createdAt: NOW,
      })),
      update: vi.fn(async () => undefined),
    };
    const uc = makeUseCases(
      {
        findById: vi.fn(async () =>
          pendingProfile({
            phone: '0812',
            related: [{ kind: 'place', slug: 'curug' }],
          }),
        ),
        setStatus: vi.fn(async () => undefined),
      },
      usaha,
      { execute: vi.fn() },
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'usaha', id: USAHA_ID },
      related: [{ kind: 'place', slug: 'curug' }],
      createdBy: USER,
    });
  });

  it('approve profile related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const usaha = {
      findById: vi.fn(async () => ({
        id: USAHA_ID,
        updatedAt: NOW,
        createdAt: NOW,
      })),
      update: vi.fn(async () => undefined),
    };
    const uc = makeUseCases(
      {
        findById: vi.fn(async () =>
          pendingProfile({ phone: '0812', related: [] }),
        ),
        setStatus: vi.fn(async () => undefined),
      },
      usaha,
      { execute: vi.fn() },
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'usaha', id: USAHA_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe('applyRelatedFromContribution integration', () => {
  it('approve new memanggil applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const uc = makeUseCases(
      {
        findById: vi.fn(async () =>
          pendingNew([{ kind: 'article', slug: 'sejarah-sambas' }]),
        ),
        setStatus: vi.fn(async () => undefined),
      },
      { existingSlugs: vi.fn(async () => new Set()) },
      {
        execute: vi.fn(async () => ({
          id: USAHA_ID,
          slug: 'usaha-baru',
          name: 'Usaha Baru',
        })),
      },
      replace,
    );

    await uc.approve(CONTRIB_ID, USER);

    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: 'usaha',
      anchorId: USAHA_ID,
      related: [{ kind: 'article', slug: 'sejarah-sambas' }],
      createdBy: USER,
    });
    applySpy.mockRestore();
  });
});