import { describe, expect, it, vi } from 'vitest';
import { feedTrendingSnapshotKey } from '../../domain/feed-trending-snapshot-key';
import type { FeedTrendingRow } from '../../domain/feed-trending.repository';
import { FeedTrendingRepositoryImpl } from '../../infrastructure/feed-trending.repository.impl';

const row = (p: Partial<FeedTrendingRow> & Pick<FeedTrendingRow, 'entityId'>): FeedTrendingRow => ({
  entityType: 'jinye',
  reason: 'TRENDING',
  score: 1,
  ...p,
});

describe('feedTrendingSnapshotKey', () => {
  it('order-invariant: urutan baris tidak mengubah fingerprint', () => {
    const a = [row({ entityId: 'a', score: 1 }), row({ entityId: 'b', score: 2 })];
    const b = [row({ entityId: 'b', score: 2 }), row({ entityId: 'a', score: 1 })];
    expect(feedTrendingSnapshotKey(a)).toBe(feedTrendingSnapshotKey(b));
  });

  it('beda skor = fingerprint beda', () => {
    const a = [row({ entityId: 'a', score: 1 })];
    const b = [row({ entityId: 'a', score: 1.000001 })];
    expect(feedTrendingSnapshotKey(a)).not.toBe(feedTrendingSnapshotKey(b));
  });
});

describe('FeedTrendingRepositoryImpl replaceGeneration skip', () => {
  const now = new Date('2024-01-01T00:00:00Z');
  const snapshot = [row({ entityId: 'j1', score: 3.5 })];

  function mockDb(opts: {
    maxGeneration: number | null;
    current: FeedTrendingRow[];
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
        // max generation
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
      // current snapshot rows
      return {
        from: vi.fn(() => ({
          where: vi.fn(async () => opts.current),
        })),
      };
    });

    return {
      db: { select, insert, run } as never,
      insert,
      run,
      insertValues,
    };
  }

  it('snapshot identik → skip INSERT + DELETE, return generation lama', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: 1700000000,
      current: snapshot,
    });
    const repo = new FeedTrendingRepositoryImpl(db);
    const gen = await repo.replaceGeneration(snapshot, now);
    expect(gen).toBe(1700000000);
    expect(insert).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('snapshot beda → INSERT + prune', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: 1700000000,
      current: [row({ entityId: 'old', score: 1 })],
    });
    const repo = new FeedTrendingRepositoryImpl(db);
    const gen = await repo.replaceGeneration(snapshot, now);
    expect(gen).toBe(Math.floor(now.getTime() / 1000));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('belum ada generation → INSERT', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: null,
      current: [],
    });
    const repo = new FeedTrendingRepositoryImpl(db);
    const gen = await repo.replaceGeneration(snapshot, now);
    expect(gen).toBe(Math.floor(now.getTime() / 1000));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rows kosong → null, tidak tulis', async () => {
    const { db, insert, run } = mockDb({
      maxGeneration: 1,
      current: snapshot,
    });
    const repo = new FeedTrendingRepositoryImpl(db);
    expect(await repo.replaceGeneration([], now)).toBeNull();
    expect(insert).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
