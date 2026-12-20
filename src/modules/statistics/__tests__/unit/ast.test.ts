import { describe, expect, it } from 'vitest';
import {
  normalizeJoinValue,
  parseAstDocumentV1,
  applyAstRowFilter,
  injectTableRowNumbers,
  probeAstAgainstRows,
} from '../../domain/ast';
import { effectiveCatalogGeoScope } from '../../domain/ast-v2';
import { probeOpendataV1Rows } from '../../application/opendata-v1-contract';

const validAstJson = JSON.stringify({
  reshape: { op: 'identity' },
  join: {
    local: { entity: 'kecamatan', field: 'name' },
    source: { field: 'uraian' },
    normalize: ['nfc', 'trim', 'collapseSpace'],
    aliases: [{ from: 'Slakau Tmr', localId: '01MD5DDYS01C644Q05XNSF9J9G' }],
  },
  encoding: {
    x: { field: 'tahun', type: 'year', label: 'Tahun' },
    y: { field: 'jumlah', type: 'int', label: 'Jumlah', unit: 'Orang' },
    series: { field: 'keterangan', type: 'string', label: 'Jenis kelamin' },
  },
});

describe('parseAstDocumentV1', () => {
  it('menerima dokumen map v1 contoh judul 94', () => {
    const ast = parseAstDocumentV1(validAstJson);
    expect(ast).not.toBeNull();
    expect(ast?.join.source.field).toBe('uraian');
    expect(ast?.join.aliases).toHaveLength(1);
    expect(ast?.encoding.y.field).toBe('jumlah');
  });

  it('menolak reshape group', () => {
    const bad = JSON.parse(validAstJson) as { reshape: { op: string } };
    bad.reshape.op = 'group';
    expect(parseAstDocumentV1(JSON.stringify(bad))).toBeNull();
  });

  it('menolak entity desa', () => {
    const bad = JSON.parse(validAstJson) as {
      join: { local: { entity: string } };
    };
    bad.join.local.entity = 'desa';
    expect(parseAstDocumentV1(JSON.stringify(bad))).toBeNull();
  });
});

describe('probeAstAgainstRows', () => {
  const ast = parseAstDocumentV1(validAstJson)!;

  it('OK untuk baris Selakau Timur', () => {
    const reason = probeAstAgainstRows(
      ast,
      [
        {
          uraian: 'Selakau Timur',
          keterangan: 'Perempuan',
          jumlah: '6668',
          tahun: '2025',
        },
      ],
      'line',
    );
    expect(reason).toBe('OK');
  });

  it('INT_PARSE_FAILED untuk titik ribuan', () => {
    const reason = probeAstAgainstRows(
      ast,
      [
        {
          uraian: 'Selakau Timur',
          keterangan: 'Perempuan',
          jumlah: '31.217',
          tahun: '2025',
        },
      ],
      'line',
    );
    expect(reason).toBe('INT_PARSE_FAILED');
  });

  it('ROWS_MISSING_FIELD jika uraian hilang', () => {
    const reason = probeAstAgainstRows(
      ast,
      [{ keterangan: 'Perempuan', jumlah: '6668', tahun: '2025' }],
      'line',
    );
    expect(reason).toBe('ROWS_MISSING_FIELD');
  });

  it('OK tabel hotel walaupun chart_type pie dan output_kind chart di DB', () => {
    const hotelAst = parseAstDocumentV1(
      JSON.stringify({
        reshape: { op: 'identity' },
        filter: { field: 'tahun', eq: '2024' },
        join: {
          local: { entity: 'kabupaten', field: 'name' },
          source: { field: '_' },
          normalize: [],
          aliases: [],
        },
        encoding: {
          x: { field: 'tahun', type: 'year', label: 'Tahun' },
          y: { field: 'keterangan', type: 'string', label: 'Nama hotel' },
          table_columns: [
            { field: 'no', type: 'int', label: 'No' },
            { field: 'keterangan', type: 'string', label: 'Nama hotel' },
            { field: 'jumlah', type: 'string', label: 'Alamat' },
          ],
        },
      }),
    )!;
    const rows = [
      {
        keterangan: 'HOTEL A',
        jumlah: 'Jl. Contoh',
        tahun: '2024',
        no: '1',
      },
    ];
    expect(probeOpendataV1Rows(hotelAst, rows, 'pie', 'chart')).toBe('OK');
  });

  it('tabel kolom url: URL HTTPS OK', () => {
    const ast = parseAstDocumentV1(
      JSON.stringify({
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
            { field: 'web', type: 'url', label: 'Situs' },
            { field: 'nama', type: 'string', label: 'Nama' },
          ],
        },
      }),
    )!;
    const okRows = [
      {
        web: 'https://example.com/x',
        nama: 'Hotel A',
        no: '1',
      },
    ];
    expect(probeOpendataV1Rows(ast, okRows, 'line', 'table')).toBe('OK');
  });

  it('tabel kolom image: URL HTTPS OK, http gagal', () => {
    const ast = parseAstDocumentV1(
      JSON.stringify({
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
            { field: 'foto_url', type: 'image', label: 'Foto' },
            { field: 'nama', type: 'string', label: 'Nama' },
          ],
        },
      }),
    )!;
    const okRows = [
      {
        foto_url: 'https://cdn.example.com/a.webp',
        nama: 'Hotel A',
        no: '1',
      },
    ];
    expect(probeOpendataV1Rows(ast, okRows, 'line', 'table')).toBe('OK');
    const badRows = [
      {
        foto_url: 'http://insecure.example.com/a.webp',
        nama: 'Hotel A',
        no: '1',
      },
    ];
    expect(probeOpendataV1Rows(ast, badRows, 'line', 'table')).toBe(
      'IMAGE_URL_INVALID',
    );
  });

  it('OK tabel hotel kabupaten (kolom teks + filter tahun)', () => {
    const hotelAst = parseAstDocumentV1(
      JSON.stringify({
        reshape: { op: 'identity' },
        filter: { field: 'tahun', eq: '2024' },
        join: {
          local: { entity: 'kabupaten', field: 'name' },
          source: { field: '_' },
          normalize: [],
          aliases: [],
        },
        encoding: {
          x: { field: 'tahun', type: 'year', label: 'Tahun' },
          y: { field: 'keterangan', type: 'string', label: 'Nama hotel' },
          table_columns: [
            { field: 'no', type: 'int', label: 'No' },
            { field: 'keterangan', type: 'string', label: 'Nama hotel' },
            { field: 'jumlah', type: 'string', label: 'Alamat' },
          ],
        },
      }),
    )!;
    const rows = applyAstRowFilter(hotelAst, [
      {
        keterangan: 'HOTEL PANTURA JAYA',
        jumlah: 'Jl. Tabrani No.62 A',
        tahun: '2024',
      },
      {
        keterangan: 'HOTEL LAMA',
        jumlah: 'Jl. Contoh',
        tahun: '2023',
      },
    ]);
    const numbered = injectTableRowNumbers(hotelAst, rows);
    expect(numbered).toHaveLength(1);
    expect(numbered[0]!.no).toBe('1');
    expect(
      probeAstAgainstRows(hotelAst, numbered, 'line', 'table'),
    ).toBe('OK');
  });
});

describe('normalizeJoinValue', () => {
  it('collapse spasi berlebih', () => {
    expect(normalizeJoinValue('  Selakau   Timur  ', ['trim', 'collapseSpace'])).toBe(
      'Selakau Timur',
    );
  });
});

describe('effectiveCatalogGeoScope', () => {
  const kecAst = JSON.stringify({
    join: { local: { entity: 'kecamatan', field: 'x' } },
  });
  const kabAst = JSON.stringify({
    join: { local: { entity: 'kabupaten', field: '_' } },
  });

  it('legacy tanpa entity = kecamatan walau kolom kabupaten/desa', () => {
    expect(effectiveCatalogGeoScope('kabupaten', '{}')).toBe('kecamatan');
    expect(effectiveCatalogGeoScope('kabupaten', '{"reshape":{"op":"identity"}}')).toBe(
      'kecamatan',
    );
    expect(effectiveCatalogGeoScope('desa', '{}')).toBe('kecamatan');
  });

  it('entity AST menang atas kolom', () => {
    expect(effectiveCatalogGeoScope('kabupaten', kecAst)).toBe('kecamatan');
    expect(effectiveCatalogGeoScope('kecamatan', kabAst)).toBe('kabupaten');
  });
});
