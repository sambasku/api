import { describe, expect, it, vi } from 'vitest';
import { WordViewsRepositoryImpl } from '../../infrastructure/word-views.repository.impl';

/**
 * Refresh pembaca sama hari: SELECT hit → jangan INSERT (single-writer).
 * Mock drizzle chain select/from/where/limit + run.
 */
describe('WordViewsRepositoryImpl recordView skip', () => {
  function mockDb(existing: boolean) {
    const limit = vi.fn(async () => (existing ? [{ wordId: 'w1' }] : []));
    const where = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    const run = vi.fn(async () => undefined);
    return { db: { select, run } as never, select, run, limit };
  }

  it('recordViewById skip INSERT bila sudah ada baris hari ini', async () => {
    const { db, run } = mockDb(true);
    const repo = new WordViewsRepositoryImpl(db);
    await repo.recordViewById('w1', 'd:device1');
    expect(run).not.toHaveBeenCalled();
  });

  it('recordViewById INSERT bila belum ada', async () => {
    const { db, run } = mockDb(false);
    const repo = new WordViewsRepositoryImpl(db);
    await repo.recordViewById('w1', 'd:device1');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('fromSearch skip kedua INSERT bila search_daily sudah ada', async () => {
    // Kedua hasViewToday return true (view + search sudah tercatat).
    const { db, run, limit } = mockDb(true);
    limit.mockResolvedValue([{ wordId: 'w1' }]);
    const repo = new WordViewsRepositoryImpl(db);
    await repo.recordViewById('w1', 'd:device1', true);
    expect(run).not.toHaveBeenCalled();
  });
});
