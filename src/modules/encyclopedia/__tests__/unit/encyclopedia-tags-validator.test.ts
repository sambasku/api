import { describe, it, expect } from 'vitest';
import {
  listArticlesQuerySchema,
  submitContributionBodySchema,
} from '../../presentation/v1/validators/encyclopedia.validator';

describe('encyclopedia tags validator', () => {
  const base = {
    kind: 'new' as const,
    title: 'Judul Artikel Uji',
    excerpt: '',
    body_md: 'Isi artikel uji tags.',
    category_id: 'sejarah',
  };

  it('lowercase otomatis untuk tag berhuruf besar', () => {
    const parsed = submitContributionBodySchema.parse({
      ...base,
      tags: ['Sejarah', 'ISTANA', 'Budaya-Lokal'],
    });
    expect(parsed.tags).toEqual(['sejarah', 'istana', 'budaya-lokal']);
  });

  it('dedupe setelah lowercase', () => {
    const parsed = submitContributionBodySchema.parse({
      ...base,
      tags: ['Sejarah', 'sejarah', 'SEJARAH'],
    });
    expect(parsed.tags).toEqual(['sejarah']);
  });

  it('normalisasi spasi underscore titik ampersand bintang', () => {
    const parsed = submitContributionBodySchema.parse({
      ...base,
      tags: [
        'tokoh sejarah',
        'ulama_sambas',
        'ulama.sambas',
        'toko & ulama',
        'toko*ulama',
      ],
    });
    expect(parsed.tags).toEqual([
      'tokoh-sejarah',
      'ulama-sambas',
      'toko-ulama',
    ]);
  });

  it('dedupe lintas bentuk setelah normalisasi', () => {
    const parsed = submitContributionBodySchema.parse({
      ...base,
      tags: ['ulama_sambas', 'ulama.sambas', 'Ulama Sambas'],
    });
    expect(parsed.tags).toEqual(['ulama-sambas']);
  });

  it('tolak tag yang setelah normalisasi kosong', () => {
    const result = submitContributionBodySchema.safeParse({
      ...base,
      tags: ['!!!'],
    });
    expect(result.success).toBe(false);
  });

  it('tolak punct-only beruntun', () => {
    const result = submitContributionBodySchema.safeParse({
      ...base,
      tags: ['(((('],
    });
    expect(result.success).toBe(false);
  });
});

describe('listArticlesQuerySchema.tag', () => {
  it('normalisasi filter tag ke slug', () => {
    const parsed = listArticlesQuerySchema.parse({
      tag: 'tokoh sejarah,ulama_sambas',
    });
    expect(parsed.tag).toEqual(['tokoh-sejarah', 'ulama-sambas']);
  });

  it('dedupe filter setelah normalisasi', () => {
    const parsed = listArticlesQuerySchema.parse({
      tag: ['Ulama Sambas', 'ulama_sambas'],
    });
    expect(parsed.tag).toEqual(['ulama-sambas']);
  });

  it('punct-only di filter di-drop', () => {
    const parsed = listArticlesQuerySchema.parse({
      tag: '!!!',
    });
    expect(parsed.tag).toBeUndefined();
  });
});
