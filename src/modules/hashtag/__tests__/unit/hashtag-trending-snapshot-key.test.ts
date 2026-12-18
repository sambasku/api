import { describe, expect, it, vi } from 'vitest';
import { hashtagTrendingSnapshotKey } from '../../domain/hashtag-trending-snapshot-key';
import type { HashtagTrendingRow } from '../../domain/hashtag-trending.repository';
import { HashtagTrendingRepositoryImpl } from '../../infrastructure/hashtag-trending.repository.impl';

const row = (
  p: Partial<HashtagTrendingRow> & Pick<HashtagTrendingRow, 'hashtagId' | 'tag'>,
): HashtagTrendingRow => ({
  score: 1,
  recentAuthors: 5,
  ...p,
});

describe('hashtagTrendingSnapshotKey', () => {
  it('order-invariant', () => {
    const a = [
      row({ hashtagId: '1', tag: 'a', score: 1 }),
      row({ hashtagId: '2', tag: 'b', score: 2 }),
    ];
    const b = [
      row({ hashtagId: '2', tag: 'b', score: 2 }),
      row({ hashtagId: '1', tag: 'a', score: 1 }),
    ];
    expect(hashtagTrendingSnapshotKey(a)).toBe(hashtagTrendingSnapshotKey(b));
  });

  it('beda recentAuthors = fingerprint beda', () => {
    const a = [row({ hashtagId: '1', tag: 'a', recentAuthors: 5 })];
    const b = [row({ hashtagId: '1', tag: 'a', recentAuthors: 6 })];
    expect(hashtagTrendingSnapshotKey(a)).not.toBe(hashtagTrendingSnapshotKey(b));
  });
});

describe('HashtagTrendingRepositoryImpl replaceGeneration skip', () => {
  const now = new Date('2024-01-01T00:00:00Z');
  const snapshot = [row({ hashtagId: 'h1', tag: 'sambas', score: 2.5, recentAuthors: 9 })];

  function mockDb(opts: {
    maxGeneration: number | null;
    current: HashtagTrendingRow[];
  }) {
    let selectCall = 0;
    const insertValues = vi.fn(() => ({
      onConflictDoNothing: vi.fn(async () => undefined),
    }));
    const insert = vi.fn(() => ({ values: insertValues }));
    const run = vi.fn(async () => undefined);

    const select = vi.fn(() => {
      selectCall += 1;
      if (selectCall === 1) {
        const limit = vi.fn(async () =>
          opts.maxGeneration == null
            ? []
            : [{ generation: opts.maxGeneration }],
        );
        return {
          from: vi.fn(() => ({
            orderBy: vi.fn(() => ({ limit })),
          })),
        };
      }
      return {
        from: vi.fn(() => ({
          where: vi.fn(async () => opts.current),
        })),
      };
    });

    return { db: { select, insert, run } as never, insert, run };
  }

  it('snapshot identik → skip INSERT + DELETE', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: 1700000000,
      current: snapshot,
    });
    const repo = new HashtagTrendingRepositoryImpl(db);
    const gen = await repo.replaceGeneration(snapshot, now);
    expect(gen).toBe(1700000000);
    expect(insert).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('snapshot beda → INSERT + prune', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: 1700000000,
      current: [row({ hashtagId: 'old', tag: 'lama' })],
    });
    const repo = new HashtagTrendingRepositoryImpl(db);
    const gen = await repo.replaceGeneration(snapshot, now);
    expect(gen).toBe(Math.floor(now.getTime() / 1000));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
