import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import {
  clearBekesahHashtags,
  type BekesahHashtagIndex,
} from '../utils/index-bekesah-hashtags';

export class DeleteBekesahUseCase {
  constructor(
    private readonly repo: BekesahRepository,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
    private readonly hashtags?: BekesahHashtagIndex,
  ) {}

  async execute(input: {
    id: string;
    userId: string;
    requestId?: string | null;
  }): Promise<void> {
    const row = await this.repo.findById(input.id);
    if (!row || row.userId !== input.userId) {
      throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
    }
    if (row.status === 'deleted_by_author') {
      await clearBekesahHashtags(this.hashtags, input.id);
      return;
    }

    const ok = await this.repo.markDeletedByAuthor(input.id, input.userId);
    if (!ok) {
      const current = await this.repo.findById(input.id);
      if (current?.userId === input.userId && current.status === 'deleted_by_author') {
        await clearBekesahHashtags(this.hashtags, input.id);
        return;
      }
      throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
    }

    await this.auditRepo.record({
      userId: input.userId,
      action: 'delete',
      entityType: 'bekesah',
      entityId: input.id,
      oldData: { status: row.status },
      newData: { status: 'deleted_by_author' },
      requestId: input.requestId ?? null,
    });
    await clearBekesahHashtags(this.hashtags, input.id);
  }
}
