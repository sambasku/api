import { NotFoundError } from '@/shared/errors/app-error';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

type ViewRepo = Pick<JinyeRepository, 'findById'> & {
  markViewed(input: {
    viewerId: string;
    jinyeId: string;
    seenAt?: Date;
    now?: Date;
    ttlHours?: number;
  }): Promise<'recorded' | 'noop'>;
};

export class RecordJinyeViewUseCase {
  constructor(private readonly repo: ViewRepo) {}

  async execute(input: { jinyeId: string; viewerId: string }): Promise<void> {
    const row = await this.repo.findById(input.jinyeId);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    if (!row || row.status !== 'published' || row.createdAt < cutoff) {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
    await this.repo.markViewed({
      jinyeId: input.jinyeId,
      viewerId: input.viewerId,
    });
  }
}
