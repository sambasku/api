import { describe, expect, it } from 'vitest';
import { buildBekesahImagePath } from '../../application/utils/public-image-path';

describe('buildBekesahImagePath', () => {
  it('menyimpan gambar di assets/bekesah dengan ekstensi mime', () => {
    const path = buildBekesahImagePath('image/jpeg');
    expect(path.startsWith('assets/bekesah/')).toBe(true);
    expect(path.endsWith('.jpg')).toBe(true);
  });

  it('pakai png untuk image/png', () => {
    const path = buildBekesahImagePath('image/png');
    expect(path.startsWith('assets/bekesah/')).toBe(true);
    expect(path.endsWith('.png')).toBe(true);
  });
});
