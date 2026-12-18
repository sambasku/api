import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahRecord } from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';

export async function requirePublishedBekesah(
  repo: Pick<BekesahRepository, 'findById'>,
  id: string,
): Promise<BekesahRecord> {
  const row = await repo.findById(id);
  if (!row || row.status !== 'published') {
    throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
  }
  return row;
}
