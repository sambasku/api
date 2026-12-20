import { describe, expect, it } from 'vitest';
import {
  escapeLikePattern,
  normalizeHashtagPrefix,
  normalizeHubQuery,
  parseHubKinds,
} from '../../domain/normalize-hub-query';

describe('normalizeHubQuery', () => {
  it('trim whitespace', () => {
    expect(normalizeHubQuery('  gawai  ')).toBe('gawai');
  });

  it('empty stays empty', () => {
    expect(normalizeHubQuery('   ')).toBe('');
  });
});

describe('normalizeHashtagPrefix', () => {
  it('strip # and non a-z', () => {
    expect(normalizeHashtagPrefix('#GaWai2026!')).toBe('gawai');
  });

  it('reject empty after strip', () => {
    expect(normalizeHashtagPrefix('#123')).toBeNull();
    expect(normalizeHashtagPrefix('')).toBeNull();
  });
});

describe('parseHubKinds', () => {
  it('default all kinds', () => {
    expect(parseHubKinds(undefined)).toEqual([
      'hashtag',
      'user',
      'word',
      'content',
      'explore',
    ]);
  });

  it('parse CSV + dedupe + ignore unknown', () => {
    expect(parseHubKinds('hashtag,user,hashtag,foo,explore')).toEqual([
      'hashtag',
      'user',
      'explore',
    ]);
  });

  it('empty CSV → all', () => {
    expect(parseHubKinds('  ,  ')).toEqual([
      'hashtag',
      'user',
      'word',
      'content',
      'explore',
    ]);
  });
});

describe('escapeLikePattern', () => {
  it('escape % _ \\', () => {
    expect(escapeLikePattern('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });
});
