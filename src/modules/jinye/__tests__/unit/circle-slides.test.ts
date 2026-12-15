import { describe, expect, it } from 'vitest';
import { takeNewestCircleSlides } from '../../application/utils/circle-slides';

describe('takeNewestCircleSlides', () => {
  it('keeps order oldest to newest and drops past the cap', () => {
    const rows = Array.from({ length: 22 }, (_, i) => ({
      id: String(i).padStart(2, '0'),
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
    }));
    const kept = takeNewestCircleSlides(rows, 20);
    expect(kept).toHaveLength(20);
    expect(kept[0]?.id).toBe('02');
    expect(kept[19]?.id).toBe('21');
  });
});
