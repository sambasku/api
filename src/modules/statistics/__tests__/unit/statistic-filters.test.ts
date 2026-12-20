import { describe, expect, it } from 'vitest';
import { applyActiveConsumerFilters, type AstDocumentV1 } from '../../domain/ast';
import {
  buildConsumerFilterOptions,
  drawerFilterSpecs,
  resolveActiveConsumerFilters,
} from '../../domain/statistic-filters';

const hotelAst = (withFilters: boolean): AstDocumentV1 => ({
  reshape: { op: 'identity' },
  join: {
    local: { entity: 'kabupaten', field: 'name' },
    source: { field: '_' },
    normalize: [],
    aliases: [],
  },
  filter: { field: 'tahun', eq: '2024' },
  filters: withFilters
    ? [
        {
          field: 'tahun',
          type: 'year',
          label: 'Tahun',
          ui: 'enum',
          default: '2024',
        },
      ]
    : undefined,
  encoding: {
    x: { field: 'tahun', type: 'year', label: 'Tahun' },
    y: { field: 'keterangan', type: 'string', label: 'Nama' },
    table_columns: [
      { field: 'no', type: 'int', label: 'No' },
      { field: 'keterangan', type: 'string', label: 'Nama' },
    ],
  },
});

describe('statistic-filters', () => {
  const rows = [
    { tahun: '2023', keterangan: 'A' },
    { tahun: '2024', keterangan: 'B' },
    { tahun: '2024', keterangan: 'C' },
  ];

  it('builds distinct tahun options sorted desc', () => {
    const opts = buildConsumerFilterOptions(hotelAst(true), rows);
    expect(opts.tahun).toEqual(['2024', '2023']);
  });

  it('synthesizes enum spec from legacy filter', () => {
    expect(drawerFilterSpecs(hotelAst(false))).toHaveLength(1);
  });

  it('resolves default when query empty', () => {
    const opts = buildConsumerFilterOptions(hotelAst(true), rows);
    const r = resolveActiveConsumerFilters(hotelAst(true), {}, opts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.active.tahun).toBe('2024');
  });

  it('enum default masuk opsi walau belum ada di baris upstream', () => {
    const ast = hotelAst(true);
    ast.filters![0]!.default = '2025';
    const opts = buildConsumerFilterOptions(ast, rows);
    expect(opts.tahun).toContain('2025');
    const r = resolveActiveConsumerFilters(ast, {}, opts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.active.tahun).toBe('2025');
  });

  it('rejects unknown tahun query', () => {
    const opts = buildConsumerFilterOptions(hotelAst(true), rows);
    const r = resolveActiveConsumerFilters(hotelAst(true), { tahun: '1999' }, opts);
    expect(r.ok).toBe(false);
  });

  it('boolean off omits active; on sets true', () => {
    const ast = hotelAst(true);
    ast.filters = [
      ...(ast.filters ?? []),
      {
        field: 'aktif',
        type: 'boolean',
        label: 'Hanya aktif',
        ui: 'boolean',
        default: 'false',
      },
    ];
    const opts = buildConsumerFilterOptions(ast, rows);
    expect(opts.aktif).toEqual(['false', 'true']);
    const off = resolveActiveConsumerFilters(ast, {}, opts);
    expect(off.ok).toBe(true);
    if (off.ok) expect(off.active.aktif).toBeUndefined();
    const on = resolveActiveConsumerFilters(ast, { aktif: 'true' }, opts);
    expect(on.ok).toBe(true);
    if (on.ok) expect(on.active.aktif).toBe('true');
  });

  it('search active only when query non-empty', () => {
    const ast = hotelAst(true);
    ast.filters = [
      ...(ast.filters ?? []),
      { field: 'keterangan', type: 'string', label: 'Nama', ui: 'search' },
    ];
    const opts = buildConsumerFilterOptions(ast, rows);
    const empty = resolveActiveConsumerFilters(ast, {}, opts);
    expect(empty.ok).toBe(true);
    if (empty.ok) expect(empty.active.keterangan).toBeUndefined();
    const withQ = resolveActiveConsumerFilters(ast, { keterangan: '  B  ' }, opts);
    expect(withQ.ok).toBe(true);
    if (withQ.ok) expect(withQ.active.keterangan).toBe('B');
  });

  it('search filters rows substring', () => {
    const ast = hotelAst(true);
    ast.filters = [
      ...(ast.filters ?? []),
      { field: 'keterangan', type: 'string', label: 'Nama', ui: 'search' },
    ];
    const hotelRows = [
      { tahun: '2024', keterangan: 'Hotel Alpha', jumlah: 'Jl A' },
      { tahun: '2024', keterangan: 'Villa Beta', jumlah: 'Jl B' },
    ];
    const out = applyActiveConsumerFilters(ast, hotelRows, {
      tahun: '2024',
      keterangan: 'alpha',
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.keterangan).toBe('Hotel Alpha');
  });
});