import { describe, expect, it, vi } from 'vitest';
import {
  GetStatisticUseCase,
  resolveStatisticOriginUrl,
} from '../../application/use-cases/get-statistic.use-case';
import type { DataStatisticWithProvider } from '../../domain/entities/statistic.entity';
import type { Region } from '@/modules/region/domain/entities/region.entity';
import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';
import type { StatisticRepository } from '../../domain/repositories/statistic.repository';

const astJson = JSON.stringify({
  reshape: { op: 'identity' },
  join: {
    local: { entity: 'kecamatan', field: 'name' },
    source: { field: 'uraian' },
    normalize: ['nfc', 'trim', 'collapseSpace'],
    aliases: [],
  },
  encoding: {
    x: { field: 'tahun', type: 'year', label: 'Tahun' },
    y: { field: 'jumlah', type: 'int', label: 'Jumlah', unit: 'Orang' },
    series: { field: 'keterangan', type: 'string', label: 'Jenis kelamin' },
  },
});

function makeRow(overrides: Partial<DataStatisticWithProvider> = {}): DataStatisticWithProvider {
  return {
    id: '01STATISTIC00000000000001',
    slug: 'penduduk-jenis-kelamin',
    providerId: '01PROVIDER000000000000001',
    categoryId: null,
    category: null,
    enabled: true,
    geoScope: 'kecamatan',
    outputKind: 'chart',
    chartType: 'line',
    mapVersion: 1,
    sourceAdapter: 'opendata_sambas_json_v1',
    sourceUrl: 'https://opendata.sambas.go.id/json/94',
    sourcePageUrl: 'https://opendata.sambas.go.id/Informasi/increment_click/example-view',
    rowsPath: 'data',
    metadataTitle: 'Kompilasi Data Penduduk Kabupaten Sambas Menurut Jenis Kelamin',
    titleTemplate: 'Kompilasi Data Penduduk Kec. {name}',
    astJson,
    createdAt: new Date(),
    updatedAt: null,
    provider: {
      id: '01PROVIDER000000000000001',
      name: 'Open Data Sambas',
      url: 'https://opendata.sambas.go.id',
      logoUrl: null,
      description: null,
      createdAt: new Date(),
      updatedAt: null,
    },
    ...overrides,
  };
}

function makeRegion(overrides: Partial<Region> = {}): Region {
  return {
    id: '01REGION0000000000000001',
    slug: 'selakau-timur',
    name: 'Selakau Timur',
    type: 'kecamatan',
    parentId: null,
    code: null,
    adm1Code: null,
    adm2Code: null,
    adm3Code: null,
    adm4Code: null,
    wikipediaUrl: null,
    lat: null,
    lng: null,
    status: 'published',
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: null,
    ...overrides,
  };
}

function makeRegionRepo(region: Region | null = makeRegion()): RegionRepository {
  return {
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findById: vi.fn(),
    findBySlug: vi.fn().mockResolvedValue(region),
    findByIdOrSlug: vi.fn(),
    list: vi.fn(),
    listPublishedCatalog: vi.fn(),
    countActiveChildren: vi.fn(),
    countPlacesUsing: vi.fn(),
  };
}

function makeRepo(row: DataStatisticWithProvider | null): StatisticRepository {
  return {
    listCategories: vi.fn(),
    findCategoryById: vi.fn(),
    findCategoryBySlug: vi.fn(),
    countStatisticsUsingCategory: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    createProvider: vi.fn(),
    updateProvider: vi.fn(),
    findProviderById: vi.fn(),
    listProviders: vi.fn(),
    findExistingSlugs: vi.fn(),
    createStatistic: vi.fn(),
    updateStatistic: vi.fn(),
    findStatisticById: vi.fn(),
    findStatisticBySlug: vi.fn().mockResolvedValue(row),
    listEnabledStatisticsPage: vi.fn(),
    listEnabledCategoryFacets: vi.fn(),
    listAllStatistics: vi.fn(),
  };
}

describe('resolveStatisticOriginUrl', () => {
  it('hanya source_page_url, bukan source_url JSON', () => {
    expect(
      resolveStatisticOriginUrl('https://opendata.sambas.go.id/Informasi/Daftardata'),
    ).toBe('https://opendata.sambas.go.id/Informasi/Daftardata');
    expect(resolveStatisticOriginUrl('')).toBeNull();
  });
});

describe('GetStatisticUseCase', () => {
  it('DISABLED bila master mati', async () => {
    const uc = new GetStatisticUseCase(
      makeRepo(makeRow({ enabled: false })),
      makeRegionRepo(),
    );
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result).toEqual({
      enabled: false,
      slug: 'penduduk-jenis-kelamin',
      reason: 'DISABLED',
    });
  });

  it('enabled true + rows saat upstream valid', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            {
              uraian: 'Selakau Timur',
              keterangan: 'Perempuan',
              jumlah: '6668',
              tahun: '2025',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(makeRepo(makeRow()), makeRegionRepo(), fetchImpl);
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.rows).toHaveLength(1);
      expect(result.originUrl).toBe(
        'https://opendata.sambas.go.id/Informasi/increment_click/example-view',
      );
      expect(result.originUrl).not.toContain('/json/');
      expect(result.provider.name).toBe('Open Data Sambas');
      expect((result.astWire.join as { source: { field: string } }).source.field).toBe(
        'uraian',
      );
    }
  });

  it('baris dengan jumlah kosong dibuang, sisanya lolos', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            { uraian: 'Selakau Timur', keterangan: 'a', jumlah: '580', tahun: '2022' },
            { uraian: 'Selakau Timur', keterangan: 'a', jumlah: '', tahun: '2023' },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(makeRepo(makeRow()), makeRegionRepo(), fetchImpl);
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.tahun).toBe('2022');
    }
  });

  it('emptyAs zero: jumlah kosong dibaca 0, baris tetap ada', async () => {
    const ast = JSON.parse(astJson) as { encoding: { y: Record<string, unknown> } };
    ast.encoding.y.emptyAs = 'zero';
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            { uraian: 'Selakau Timur', keterangan: 'a', jumlah: '580', tahun: '2022' },
            { uraian: 'Selakau Timur', keterangan: 'a', jumlah: '', tahun: '2023' },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(
      makeRepo(makeRow({ astJson: JSON.stringify(ast) })),
      makeRegionRepo(),
      fetchImpl,
    );
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.rows).toHaveLength(2);
      expect(result.rows[1]?.jumlah).toBe('0');
    }
  });

  it('AST_INVALID bila emptyAs bukan zero', async () => {
    const ast = JSON.parse(astJson) as { encoding: { y: Record<string, unknown> } };
    ast.encoding.y.emptyAs = 'null';
    const uc = new GetStatisticUseCase(
      makeRepo(makeRow({ astJson: JSON.stringify(ast) })),
      makeRegionRepo(),
    );
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result).toEqual({
      enabled: false,
      slug: 'penduduk-jenis-kelamin',
      reason: 'AST_INVALID',
    });
  });

  it('inline v2: payload markdown + output_kind markdown', async () => {
    const astJsonInline = JSON.stringify({
      reshape: { op: 'identity' },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        y: { field: '_', type: 'string', label: '-' },
      },
      payload: {
        markdown: '# Judul\n\n| A | B |\n| --- | --- |\n| 1 | 2 |',
      },
    });
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          mapVersion: 2,
          sourceAdapter: 'ast_inline_v2',
          sourceUrl: '',
          outputKind: 'markdown',
          geoScope: 'kabupaten',
          astJson: astJsonInline,
        }),
      ),
      makeRegionRepo(),
    );
    const result = await uc.execute('md-sample');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.outputKind).toBe('markdown');
      expect(result.rows).toHaveLength(0);
      expect((result.astWire.payload as { markdown?: string })?.markdown).toContain('# Judul');
    }
  });

  it('inline v2: payload markdown tetap jalan bila output_kind di DB masih chart', async () => {
    const astJsonInline = JSON.stringify({
      reshape: { op: 'identity' },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        y: { field: '_', type: 'string', label: '-' },
      },
      payload: { markdown: '# Dari chart' },
    });
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          mapVersion: 2,
          sourceAdapter: 'ast_inline_v2',
          sourceUrl: '',
          outputKind: 'chart',
          geoScope: 'kabupaten',
          chartType: 'line',
          astJson: astJsonInline,
        }),
      ),
      makeRegionRepo(),
    );
    const result = await uc.execute('md-chart-fallback');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.outputKind).toBe('markdown');
    }
  });

  it('inline v2: galeri kolom image + data[] (contoh placehold.co)', async () => {
    const astJsonInline = JSON.stringify({
      reshape: { op: 'identity' },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        y: { field: 'nama', type: 'string', label: 'Nama usaha' },
        table_columns: [
          { field: 'no', type: 'int', label: 'No' },
          { field: 'foto_url', type: 'image', label: 'Foto' },
          { field: 'nama', type: 'string', label: 'Nama usaha' },
          { field: 'jenis', type: 'string', label: 'Jenis' },
        ],
      },
      filters: [
        { field: 'nama', type: 'string', label: 'Nama', ui: 'search' },
      ],
      data: [
        {
          foto_url: 'https://placehold.co/96x96/png?text=RS',
          nama: 'RSUD Kabupaten Sambas',
          jenis: 'Rumah sakit',
        },
        {
          foto_url: 'https://placehold.co/96x96/png?text=PK',
          nama: 'Puskesmas Sambas Kota',
          jenis: 'Puskesmas',
        },
      ],
    });
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          mapVersion: 2,
          sourceAdapter: 'ast_inline_v2',
          sourceUrl: '',
          outputKind: 'table',
          geoScope: 'kabupaten',
          astJson: astJsonInline,
        }),
      ),
      makeRegionRepo(),
    );
    const result = await uc.execute('galeri-inline');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0]?.foto_url).toMatch(/^https:/);
      expect(result.astWire).not.toHaveProperty('data');
    }
  });

  it('inline v2: output_kind chart + table_columns → efektif table + enabled', async () => {
    const astJsonInline = JSON.stringify({
      reshape: { op: 'identity' },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        y: { field: 'nama', type: 'string', label: 'Nama' },
        table_columns: [
          { field: 'no', type: 'int', label: 'No' },
          { field: 'nama', type: 'string', label: 'Nama' },
        ],
      },
      data: [{ nama: 'Contoh' }],
    });
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          mapVersion: 2,
          sourceAdapter: 'ast_inline_v2',
          sourceUrl: '',
          outputKind: 'chart',
          geoScope: 'kabupaten',
          astJson: astJsonInline,
        }),
      ),
      makeRegionRepo(),
    );
    const result = await uc.execute('inline-tabel');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.outputKind).toBe('table');
      expect(result.rows).toHaveLength(1);
    }
  });

  it('inline v2: filters[] + slice baris', async () => {
    const astJsonInline = JSON.stringify({
      reshape: { op: 'identity' },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        y: { field: 'keterangan', type: 'string', label: 'Nama' },
        table_columns: [
          { field: 'no', type: 'int', label: 'No' },
          { field: 'keterangan', type: 'string', label: 'Nama' },
        ],
      },
      filters: [
        {
          field: 'tahun',
          type: 'year',
          label: 'Tahun',
          ui: 'enum',
          default: '2024',
        },
      ],
      data: [
        { tahun: '2023', keterangan: 'Lama' },
        { tahun: '2024', keterangan: 'Baru' },
      ],
    });
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          mapVersion: 2,
          sourceAdapter: 'ast_inline_v2',
          sourceUrl: '',
          outputKind: 'table',
          geoScope: 'kabupaten',
          astJson: astJsonInline,
        }),
      ),
      makeRegionRepo(),
    );
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(result.filterOptions.tahun).toEqual(['2024', '2023']);
      expect(result.activeFilters.tahun).toBe('2024');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.keterangan).toBe('Baru');
    }
  });

  it('CONTRACT_BROKEN bila jumlah bertitik', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            {
              uraian: 'Selakau Timur',
              keterangan: 'Perempuan',
              jumlah: '6.668',
              tahun: '2025',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(makeRepo(makeRow()), makeRegionRepo(), fetchImpl);
    const result = await uc.execute('penduduk-jenis-kelamin');
    expect(result).toEqual({
      enabled: false,
      slug: 'penduduk-jenis-kelamin',
      reason: 'CONTRACT_BROKEN',
    });
  });

  it('opendata: {id_wilayah} dari source_url_map + region_slug', async () => {
    const jawaiId = '01MD5DDYS01C644Q05XNSF9J9G';
    const astWithMap = JSON.stringify({
      ...JSON.parse(astJson),
      source_url_map: [{ localId: jawaiId, to: 'asdadasasd' }],
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            {
              uraian: 'Selakau Timur',
              keterangan: 'Perempuan',
              jumlah: '100',
              tahun: '2025',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          astJson: astWithMap,
          sourceUrl: 'https://vendor.test/wilayah/{id_wilayah}/json',
        }),
      ),
      makeRegionRepo(makeRegion({ id: jawaiId, slug: 'selakau-timur' })),
      fetchImpl,
    );
    const result = await uc.execute('penduduk-jenis-kelamin', {
      region_slug: 'selakau-timur',
    });
    expect(result.enabled).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://vendor.test/wilayah/asdadasasd/json',
      expect.anything(),
    );
  });

  it('opendata: source_url + source_page_url pakai template + region_slug', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            {
              uraian: 'Selakau Timur',
              keterangan: 'Perempuan',
              jumlah: '100',
              tahun: '2025',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const uc = new GetStatisticUseCase(
      makeRepo(
        makeRow({
          sourceUrl: 'https://opendata.sambas.go.id/json/view/{slug}',
          sourcePageUrl:
            'https://opendata.sambas.go.id/Informasi/increment_click/{name}',
        }),
      ),
      makeRegionRepo(),
      fetchImpl,
    );
    const result = await uc.execute('penduduk-jenis-kelamin', {
      region_slug: 'selakau-timur',
    });
    expect(result.enabled).toBe(true);
    if (result.enabled) {
      expect(fetchImpl).toHaveBeenCalledWith(
        'https://opendata.sambas.go.id/json/view/selakau-timur',
        expect.anything(),
      );
      expect(result.originUrl).toContain('Selakau%20Timur');
    }
  });
});
