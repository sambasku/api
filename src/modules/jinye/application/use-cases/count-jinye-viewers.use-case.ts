import { NotFoundError } from '@/shared/errors/app-error';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

type CountRepo = Pick<JinyeRepository, 'findById'> & {
  countViewers(jinyeId: string): Promise<number>;
};

export class CountJinyeViewersUseCase {
  constructor(private readonly repo: CountRepo) {}

  async execute(jinyeId: string): Promise<number> {
    const jinye = await this.repo.findById(jinyeId);
    if (!jinye) {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
    return this.repo.countViewers(jinyeId);
  }
}