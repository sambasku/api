import { describe, expect, it } from 'vitest';
import {
  normalizePlaceAliasKey,
  normalizePlaceAliases,
} from '../../infrastructure/place.repository.impl';

describe('normalizePlaceAliases (#451)', () => {
  it('trim, collapse whitespace, dedupe case-insensitive', () => {
    expect(
      normalizePlaceAliases([
        '  Kraton  ',
        'kraton',
        'Keraton',
        '',
        '   ',
      ]),
    ).toEqual([
      { name: 'Kraton', nameNormalized: 'kraton' },
      { name: 'Keraton', nameNormalized: 'keraton' },
    ]);
  });

  it('cap max 10 aliases', () => {
    const input = Array.from({ length: 15 }, (_, i) => `alias-${i}`);
    expect(normalizePlaceAliases(input)).toHaveLength(10);
  });

  it('skip nama lebih dari 80 karakter', () => {
    expect(normalizePlaceAliases(['a'.repeat(81), 'ok'])).toEqual([
      { name: 'ok', nameNormalized: 'ok' },
    ]);
  });

  it('normalizePlaceAliasKey lower + collapse', () => {
    expect(normalizePlaceAliasKey('  Kra  Ton  ')).toBe('kra ton');
  });
});
