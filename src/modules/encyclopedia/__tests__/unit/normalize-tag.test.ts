import { describe, it, expect } from 'vitest';
import { normalizeTag } from '../../application/utils/article.utils';

describe('normalizeTag', () => {
  it.each([
    // Kelompok A - separator kata
    ['tokoh sejarah', 'tokoh-sejarah'],
    ['ulama_sambas', 'ulama-sambas'],
    ['ulama.sambas', 'ulama-sambas'],
    ['toko & ulama', 'toko-ulama'],
    ['toko&ulama', 'toko-ulama'],
    ['toko * ulama', 'toko-ulama'],
    ['toko*ulama', 'toko-ulama'],
    ['toko + ulama', 'toko-ulama'],
    ['toko=ulama', 'toko-ulama'],
    ['toko|ulama', 'toko-ulama'],
    ['Tokoh_Sejarah.Lokal', 'tokoh-sejarah-lokal'],
    ['Sambas (Kalbar)', 'sambas-kalbar'],
    ['a,b', 'a-b'],
    ['tokoh;sejarah', 'tokoh-sejarah'],
    ['tokoh:sejarah', 'tokoh-sejarah'],
    ['tokoh/sejarah', 'tokoh-sejarah'],
    ['tokoh@sejarah', 'tokoh-sejarah'],
    // Kelompok B - punct mengapit / beruntun
    ['((((tokoh', 'tokoh'],
    ['tokoh))))', 'tokoh'],
    ['(tokoh)', 'tokoh'],
    ['*tokoh*', 'tokoh'],
    ['**bold**', 'bold'],
    ['[ulama]', 'ulama'],
    ['{sambas}', 'sambas'],
    ['toko  &  ulama!!!', 'toko-ulama'],
    ['ulama--sambas', 'ulama-sambas'],
    ['ulama___sambas', 'ulama-sambas'],
    ['-already-slug-', 'already-slug'],
    // Kelompok C - unicode / whitespace aneh
    ['café sambas', 'cafe-sambas'],
    ['ｕｌａｍａ', 'ulama'],
    ['😊 tokoh', 'tokoh'],
    ['tokoh\u200Bsejarah', 'tokoh-sejarah'],
    ['tokoh\nsejarah', 'tokoh-sejarah'],
    ['tokoh\tsejarah', 'tokoh-sejarah'],
    ['ulama — sambas', 'ulama-sambas'],
    ['ulama – sambas', 'ulama-sambas'],
    ['Ulama Sambas', 'ulama-sambas'],
    ['100% ulama', '100-ulama'],
  ] as const)('%j → %j', (input, expected) => {
    expect(normalizeTag(input)).toBe(expected);
  });

  it.each([
    '((((',
    '---***---',
    '&*&*',
    '!!!',
    '---',
    '___',
    '  ',
    'العربية',
    '中文',
  ] as const)('tolak / null untuk %j', (input) => {
    expect(normalizeTag(input)).toBeNull();
  });

  it('truncate panjang tanpa trailing hyphen', () => {
    const long = 'aaaa-bbbb-cccc-dddd-eeee-ffff-gggg-hhhh-iiii-jjjj';
    const slug = normalizeTag(long);
    expect(slug).not.toBeNull();
    expect(slug!.length).toBeLessThanOrEqual(40);
    expect(slug).not.toMatch(/^-|-$/);
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('crafted slice di hyphen tidak sisakan trailing -', () => {
    const crafted = `${'x'.repeat(39)}-yyyy`;
    const slug = normalizeTag(crafted);
    expect(slug).toBe('x'.repeat(39));
    expect(slug).not.toMatch(/-$/);
  });
});
