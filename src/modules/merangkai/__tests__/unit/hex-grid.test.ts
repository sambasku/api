import { describe, expect, it } from 'vitest';
import { hexNeighbors, isValidHexPath } from '../../domain/hex-grid';

describe('hex-grid', () => {
  it('even row has six in-bounds neighbors when interior', () => {
    const n = hexNeighbors(2, 2);
    expect(n).toHaveLength(6);
  });

  it('rejects reuse cell in path', () => {
    expect(
      isValidHexPath([
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 0, c: 0 },
      ]),
    ).toBe(false);
  });

  it('rejects non-adjacent jump', () => {
    expect(
      isValidHexPath([
        { r: 0, c: 0 },
        { r: 0, c: 2 },
      ]),
    ).toBe(false);
  });
});