import { describe, expect, it } from 'vitest';
import {
  normalizeJoinValue,
  parseAstDocumentV1,
  probeAstAgainstRows,
} from '../../domain/ast';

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
});

describe('normalizeJoinValue', () => {
  it('collapse spasi berlebih', () => {
    expect(normalizeJoinValue('  Selakau   Timur  ', ['trim', 'collapseSpace'])).toBe(
      'Selakau Timur',
    );
  });
});
