import type { JinyeCirclePage } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

type CircleRepo = Pick<JinyeRepository, never> & {
  listCircles(input: {
    viewerId?: string | null;
    limit: number;
    now?: Date;
    ttlHours?: number;
  }): Promise<JinyeCirclePage>;
};

export class ListJinyeCirclesUseCase {
  constructor(private readonly repo: CircleRepo) {}

  async execute(input: {
    viewerId?: string | null;
    limit?: number;
  }): Promise<JinyeCirclePage> {
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 50);
    return this.repo.listCircles({
      viewerId: input.viewerId ?? null,
      limit,
    });
  }
}
