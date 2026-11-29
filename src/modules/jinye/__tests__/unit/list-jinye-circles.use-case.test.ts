import { describe, expect, it, vi } from 'vitest';
import { ListJinyeCirclesUseCase } from '../../application/use-cases/list-jinye-circles.use-case';

describe('ListJinyeCirclesUseCase', () => {
  it('normalisasi limit ke max 50 dan teruskan viewer', async () => {
    const mockListCircles = vi.fn(async () => ({ me: null, items: [] }));
    const repo = {
      listCircles: mockListCircles,
    } as never;

    await new ListJinyeCirclesUseCase(repo).execute({
      viewerId: 'u1',
      limit: 999,
    });

    expect(mockListCircles).toHaveBeenCalledWith({
      viewerId: 'u1',
      limit: 50,
    });
  });
});
