import { describe, expect, it, vi } from 'vitest';
import { PurgeExpiredJinyeViewsUseCase } from '../../application/use-cases/purge-expired-jinye-views.use-case';

describe('PurgeExpiredJinyeViewsUseCase', () => {
  it('mengembalikan jumlah baris terhapus dan idempoten pada run berikutnya', async () => {
    const purgeExpiredViews = vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(0);
    const uc = new PurgeExpiredJinyeViewsUseCase({ purgeExpiredViews });

    expect(await uc.execute()).toEqual({ deleted: 3 });
    expect(await uc.execute()).toEqual({ deleted: 0 });
    expect(purgeExpiredViews).toHaveBeenCalledTimes(2);
  });
});
