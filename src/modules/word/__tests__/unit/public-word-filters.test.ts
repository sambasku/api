import { describe, expect, it } from 'vitest';
import {
  parseCategoriesCsv,
  resolvePublicCategoryFilter,
} from '../../application/utils/public-word-filters';

describe('public-word-filters', () => {
  it('parseCategoriesCsv trim dedupe dan cap 20', () => {
    expect(parseCategoriesCsv(undefined)).toBeUndefined();
    expect(parseCategoriesCsv('')).toBeUndefined();
    expect(parseCategoriesCsv(' a , b , a ')).toEqual(['a', 'b']);
    const many = Array.from({ length: 25 }, (_, i) => `id${i}`).join(',');
    expect(parseCategoriesCsv(many)).toHaveLength(20);
  });

  it('resolvePublicCategoryFilter: categories mengalahkan category', () => {
    expect(
      resolvePublicCategoryFilter({
        category: 'Makanan',
        categories: ['01A', '01B'],
      }),
    ).toEqual({ categories: ['01A', '01B'] });
    expect(resolvePublicCategoryFilter({ category: 'Makanan' })).toEqual({
      category: 'Makanan',
    });
    expect(resolvePublicCategoryFilter({})).toEqual({});
  });
});
