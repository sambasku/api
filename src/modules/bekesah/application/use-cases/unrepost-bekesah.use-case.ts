import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';

export class UnrepostBekesahUseCase {
  constructor(
    private readonly repo: Pick<
      BekesahRepository,
      'findPlainRepostByUser' | 'markDeletedByAuthor' | 'adjustCount'
    >,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
    private readonly activityEvents?: {
      safe: (cmd: {
        kind: 'bekesah_reposted';
        actorId: string;
        targetId: string;
        dedupeKey: string;
        hidden: true;
      }) => Promise<void>;
    },
  ) {}

  async execute(input: {
    bekesahId: string;
    userId: string;
    requestId?: string | null;
  }): Promise<void> {
    await assertCanContribute(input.userId);
    const repost = await this.repo.findPlainRepostByUser(input.bekesahId, input.userId);
    if (!repost) {
      throw new NotFoundError('BEKESAH_REPOST_NOT_FOUND', 'Repost tidak ditemukan');
    }
    const ok = await this.repo.markDeletedByAuthor(repost.id, input.userId);
    if (!ok) {
      throw new NotFoundError('BEKESAH_REPOST_NOT_FOUND', 'Repost tidak ditemukan');
    }
    await this.repo.adjustCount(input.bekesahId, 'repost', -1);
    await this.auditRepo.record({
      userId: input.userId,
      action: 'delete',
      entityType: 'bekesah',
      entityId: repost.id,
      newData: { kind: 'unrepost', original_id: input.bekesahId },
      requestId: input.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'bekesah_reposted',
      actorId: input.userId,
      targetId: repost.id,
      dedupeKey: `bekesah_repost:${input.userId}:${input.bekesahId}`,
      hidden: true,
    });
  }
}
