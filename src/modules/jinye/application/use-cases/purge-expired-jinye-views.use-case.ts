import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

type PurgeRepo = Pick<JinyeRepository, never> & {
  purgeExpiredViews(input: { cutoff: Date }): Promise<number>;
};

export class PurgeExpiredJinyeViewsUseCase {
  constructor(private readonly repo: PurgeRepo) {}

  async execute(now = new Date()): Promise<{ deleted: number }> {
    // Viewers tidak hangus by TTL circle; cutoff hanya warisan signature.
    // Repo membersihkan row bila Jinye target sudah tidak published.
    const cutoff = new Date(now.getTime() - 25 * 60 * 60 * 1000);
    const deleted = await this.repo.purgeExpiredViews({ cutoff });
    return { deleted };
  }
}
