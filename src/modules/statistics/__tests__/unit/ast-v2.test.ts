import { describe, expect, it } from 'vitest';
import {
  consumerRowAstFromV2,
  parseAstDocumentV2,
} from '../../domain/ast-v2';

describe('parseAstDocumentV2 filters', () => {
  const base = {
    reshape: { op: 'identity' as const },
    join: {
      local: { entity: 'kabupaten', field: 'name' },
      source: { field: '_' },
      normalize: [] as const,
      aliases: [] as const,
    },
    encoding: {
      y: { field: 'nama', type: 'string', label: 'Nama' },
      table_columns: [
        { field: 'no', type: 'int', label: 'No' },
        { field: 'nama', type: 'string', label: 'Nama' },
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
    data: [{ tahun: '2024', nama: 'A' }],
  };

  it('parses filters[] on v2 inline document', () => {
    const ast = parseAstDocumentV2(JSON.stringify(base));
    expect(ast?.filters).toHaveLength(1);
    expect(ast?.filters?.[0]?.field).toBe('tahun');
    expect(consumerRowAstFromV2(ast!).filters).toHaveLength(1);
  });
});