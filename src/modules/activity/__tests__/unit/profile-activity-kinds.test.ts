import { describe, expect, it } from 'vitest';
import {
  profileCategoryOfEvent,
  profileKindsForFilter,
} from '../../domain/profile-activity-kinds';

describe('profile-activity-kinds', () => {
  it('chip kamus tidak memuat jinye atau komentar sosial', () => {
    const kinds = profileKindsForFilter('kamus') ?? [];
    expect(kinds).not.toContain('jinye_created');
    expect(kinds).not.toContain('comment_created');
    expect(kinds).toContain('word_created');
  });

  it('chip sosial memuat jinye, diskusi, dan bekesah', () => {
    const kinds = profileKindsForFilter('sosial') ?? [];
    expect(kinds).toContain('jinye_created');
    expect(kinds).toContain('discussion_created');
    expect(kinds).toContain('bekesah_created');
    expect(kinds).toContain('comment_created');
  });

  it('kind=bekesah alias ke sosial', () => {
    expect(profileKindsForFilter('bekesah')).toEqual(profileKindsForFilter('sosial'));
  });

  it('profileCategoryOfEvent: jinye → sosial', () => {
    expect(profileCategoryOfEvent('jinye_created')).toBe('sosial');
    expect(profileCategoryOfEvent('word_created')).toBe('kamus');
  });

  it('profileCategoryOfEvent: bekesah → kind wire bekesah', () => {
    expect(profileCategoryOfEvent('bekesah_created')).toBe('bekesah');
    expect(profileCategoryOfEvent('bekesah_reposted')).toBe('bekesah');
  });
});