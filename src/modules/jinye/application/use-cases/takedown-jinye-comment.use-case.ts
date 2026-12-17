import { NotFoundError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import {
  clearSocialHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';

export class TakedownJinyeCommentUseCase {
  constructor(
    private readonly repo: JinyeRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(cmd: {
    commentId: string;
    actorId: string;
    requestId?: string | null;
  }): Promise<void> {
    const ok = await this.repo.takedownComment(cmd.commentId, cmd.actorId);
    if (!ok) {
      const current = await this.repo.findCommentById(cmd.commentId);
      if (current?.status === 'taken_down') {
        await clearSocialHashtags(this.hashtags, 'comment', cmd.commentId);
        return;
      }
      throw new NotFoundError(
        'JINYE_COMMENT_NOT_FOUND',
        'Komentar Jinye tidak ditemukan',
      );
    }
    await this.repo.retireAskMeaningForComment?.(cmd.commentId);
    await this.auditRepo.record({
      userId: cmd.actorId,
      action: 'takedown',
      entityType: 'jinye_comment',
      entityId: cmd.commentId,
      oldData: { status: 'published' },
      newData: { status: 'taken_down' },
      requestId: cmd.requestId ?? null,
    });
    await clearSocialHashtags(this.hashtags, 'comment', cmd.commentId);
  }
}
