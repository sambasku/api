import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { BekesahCommentRepository } from '../../domain/repositories/bekesah-comment.repository';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';

export class DeleteBekesahCommentUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'adjustCount'>,
    private readonly comments: BekesahCommentRepository,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
  ) {}

  async execute(cmd: {
    bekesahId: string;
    id: string;
    userId: string;
    requestId?: string | null;
  }): Promise<void> {
    const existing = await this.comments.findById(cmd.id);
    if (!existing || existing.bekesahId !== cmd.bekesahId) {
      throw new NotFoundError('BEKESAH_COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }
    if (existing.userId !== cmd.userId) {
      throw new ForbiddenError('FORBIDDEN', 'Hanya penulis yang boleh menghapus');
    }
    if (existing.status === 'deleted_by_author') return;
    if (existing.status !== 'published') {
      throw new NotFoundError('BEKESAH_COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }

    const ok = await this.comments.markDeletedByAuthor(cmd.id, cmd.userId);
    if (!ok) {
      const current = await this.comments.findById(cmd.id);
      if (current?.status === 'deleted_by_author' && current.userId === cmd.userId) return;
      throw new NotFoundError('BEKESAH_COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
    }

    await this.posts.adjustCount(existing.bekesahId, 'comment', -1);
    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'delete',
      entityType: 'bekesah_comment',
      entityId: cmd.id,
      newData: { status: 'deleted_by_author' },
      requestId: cmd.requestId ?? null,
    });
  }
}
