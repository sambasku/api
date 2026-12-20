import { describe, expect, it } from 'vitest';
import { MERANGKAI_POOL_MIN_COUNT } from '../../domain/merangkai-constants';

/** Gate dokumentasi: count nyata di e2e dengan DB seed. */
describe('merangkai pool audit gate constant', () => {
  it('MERANGKAI_POOL_MIN_COUNT is documented threshold', () => {
    expect(MERANGKAI_POOL_MIN_COUNT).toBeGreaterThanOrEqual(100);
  });
});