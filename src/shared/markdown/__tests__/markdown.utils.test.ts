import { describe, expect, it } from 'vitest';
import {
  assertAllowedMarkdownImages,
  extractImageUrls,
  isAllowedImageUrl,
  normalizeIngredientsToMarkdown,
  stripMarkdown,
} from '../markdown.utils';

describe('markdown.utils', () => {
  it('stripMarkdown removes common formatting while keeping readable text', () => {
    const out = stripMarkdown(
      '# Pantai Temajuk\n\nTempat **indah** dengan [peta](https://sambasku.com) dan ![foto](https://cdn.jsdelivr.net/a.webp).',
    );
    expect(out).toContain('Pantai Temajuk');
    expect(out).toContain('Tempat indah dengan peta dan foto.');
    expect(out).not.toContain('**');
    expect(out).not.toContain('https://');
  });

  it('extractImageUrls extracts markdown image targets', () => {
    const urls = extractImageUrls(
      'intro ![a](https://cdn.jsdelivr.net/1.webp) mid ![b](https://evil.example/x.png "t")',
    );
    expect(urls).toEqual([
      'https://cdn.jsdelivr.net/1.webp',
      'https://evil.example/x.png',
    ]);
  });

  it('assertAllowedMarkdownImages allows trusted hosts and rejects others', () => {
    expect(() =>
      assertAllowedMarkdownImages(
        '![ok](https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/places/a.webp)',
      ),
    ).not.toThrow();

    expect(() =>
      assertAllowedMarkdownImages('![bad](https://evil.example/a.png)', 'short_description'),
    ).toThrow(/luar/i);

    expect(() =>
      assertAllowedMarkdownImages('![bad](http://cdn.jsdelivr.net/a.png)'),
    ).toThrow();
  });

  it('isAllowedImageUrl enforces https and host allowlist', () => {
    expect(isAllowedImageUrl('https://ik.imagekit.io/sambasku/a.webp')).toBe(true);
    expect(isAllowedImageUrl('http://ik.imagekit.io/sambasku/a.webp')).toBe(false);
    expect(isAllowedImageUrl('javascript:alert(1)')).toBe(false);
  });

  it('normalizeIngredientsToMarkdown converts legacy arrays and trims strings', () => {
    expect(normalizeIngredientsToMarkdown(['Beras', ' Santan ', ''])).toBe(
      '- Beras\n- Santan',
    );
    expect(normalizeIngredientsToMarkdown('  - Tepung\n- Gula  ')).toBe(
      '- Tepung\n- Gula',
    );
    expect(normalizeIngredientsToMarkdown([])).toBeNull();
    expect(normalizeIngredientsToMarkdown('   ')).toBeNull();
    expect(normalizeIngredientsToMarkdown(null)).toBeNull();
  });
});
