import { describe, expect, it } from 'vitest';
import { parseHashtags } from '../../domain/parse-hashtags';

describe('parseHashtags', () => {
  it('extracts lower a-z tags in order, unique', () => {
    expect(parseHashtags('Halo #Gawai dan #gawai #Sambas')).toEqual([
      'gawai',
      'sambas',
    ]);
  });

  it('rejects digit underscore and C# / URL fragments', () => {
    expect(parseHashtags('x #sambas2026 y C# z https://a.com/#frag #ok')).toEqual([
      'ok',
    ]);
  });

  it('caps at 30 and max length 50', () => {
    const explicit = Array.from({ length: 35 }, (_, i) => {
      const name = `tag${String.fromCharCode(97 + (i % 26))}${'x'.repeat(Math.floor(i / 26))}`;
      return `#${name}`;
    }).join(' ');
    expect(parseHashtags(explicit)).toHaveLength(30);
    expect(parseHashtags(`#${'a'.repeat(51)}`)).toEqual([]);
    expect(parseHashtags(`#${'a'.repeat(50)}`)).toEqual(['a'.repeat(50)]);
  });
});