import { describe, expect, it, vi } from 'vitest';
import {
  decodeTimelineCursor,
  encodeTimelineCursor,
  ListHashtagTimelineUseCase,
  normalizeTimelineTag,
} from '../../application/list-hashtag-timeline.use-case';
import type { HashtagTimelineItem } from '../../domain/hashtag-timeline.repository';

function item(
  partial: Partial<HashtagTimelineItem> & Pick<HashtagTimelineItem, 'useId' | 'id'>,
): HashtagTimelineItem {
  return {
    kind: 'jinye',
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
    author: {
      id: 'u1',
      username: 'alice',
      displayName: 'Alice',
      avatarUrl: null,
    },
    ...partial,
  };
}

describe('normalizeTimelineTag', () => {
  it('accepts a-z only', () => {
    expect(normalizeTimelineTag('#Gawai')).toBe('gawai');
    expect(normalizeTimelineTag('sambas2026')).toBeNull();
    expect(normalizeTimelineTag('')).toBeNull();
  });
});

describe('timeline cursor', () => {
  it('round-trips', () => {
    const row = item({ useId: 'use1', id: 'src1' });
    const enc = encodeTimelineCursor(row);
    expect(decodeTimelineCursor(enc)).toEqual({
      createdAt: row.createdAt,
      useId: 'use1',
    });
  });
});

describe('ListHashtagTimelineUseCase', () => {
  it('returns empty for invalid tag without hitting repo', async () => {
    const listTimeline = vi.fn();
    const uc = new ListHashtagTimelineUseCase({ listTimeline });
    const out = await uc.execute({ tag: 'bad1' });
    expect(out).toEqual({ items: [], nextCursor: null });
    expect(listTimeline).not.toHaveBeenCalled();
  });

  it('pages with next_cursor when more than limit', async () => {
    const rows = [
      item({ useId: 'u3', id: 'a', createdAt: new Date(3000) }),
      item({ useId: 'u2', id: 'b', createdAt: new Date(2000) }),
      item({ useId: 'u1', id: 'c', createdAt: new Date(1000) }),
    ];
    const listTimeline = vi.fn(async () => rows);
    const uc = new ListHashtagTimelineUseCase({ listTimeline });
    const out = await uc.execute({ tag: 'gawai', limit: 2 });
    expect(out.items).toHaveLength(2);
    expect(out.nextCursor).toBe(encodeTimelineCursor(rows[1]!));
    expect(listTimeline).toHaveBeenCalledWith(
      expect.objectContaining({ tag: 'gawai', limit: 3 }),
    );
  });
});
