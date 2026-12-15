import { describe, expect, it } from 'vitest';
import {
  CIRCLE_WINDOW_MS,
  circleSeenPurgeBefore,
  takeNewestCircleSlides,
} from '../../application/utils/circle-slides';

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

  it('keeps seen inside the 24h window when a new Jinye is created', () => {
    const now = Date.UTC(2026, 5, 2, 12, 0, 0);
    const cutoff = circleSeenPurgeBefore(now);
    expect(now - cutoff.getTime()).toBe(CIRCLE_WINDOW_MS);
    const inside = new Date(now - CIRCLE_WINDOW_MS + 1000);
    const outside = new Date(now - CIRCLE_WINDOW_MS - 1000);
    expect(inside.getTime() < cutoff.getTime()).toBe(false);
    expect(outside.getTime() < cutoff.getTime()).toBe(true);
  });
});
