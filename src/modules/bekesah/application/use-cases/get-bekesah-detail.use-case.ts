import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahCard } from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';

export class GetBekesahDetailUseCase {
  constructor(private readonly repo: BekesahRepository) {}

  async execute(id: string, viewerId: string | null): Promise<BekesahCard> {
    const row = await this.repo.findVisibleById(id, viewerId);
    if (!row) {
      throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
    }
    return row;
  }
}
