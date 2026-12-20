import { NotFoundError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { PronunciationStoragePort } from '@/modules/word/application/ports/pronunciation-storage.port';
import type { PantunRepository } from '../../domain/repositories/pantun.repository';
import {
  clearSocialHashtags,
  type SocialHashtagIndex,
} from '@/modules/hashtag/application/social-hashtag-index';

export class TakedownPantunReplyUseCase {
  constructor(
    private readonly repo: PantunRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly audioStorage?: PronunciationStoragePort,
    private readonly hashtags?: SocialHashtagIndex,
  ) {}

  async execute(cmd: {
    replyId: string;
    actorId: string;
    requestId?: string | null;
  }): Promise<void> {
    const existing = await this.repo.findReplyById(cmd.replyId);
    const ok = await this.repo.takedownReply(cmd.replyId, cmd.actorId);
    if (!ok) {
      if (existing?.status === 'taken_down') {
        await clearSocialHashtags(this.hashtags, 'pantun_reply', cmd.replyId);
        return;
      }
      throw new NotFoundError(
        'PANTUN_REPLY_NOT_FOUND',
        'Balasan tidak ditemukan',
      );
    }
    if (
      existing?.audio?.providerFileId &&
      existing.audio.sha &&
      this.audioStorage
    ) {
      try {
        await this.audioStorage.delete(
          existing.audio.providerFileId,
          existing.audio.sha,
        );
      } catch {
        // best-effort
      }
    }
    await this.auditRepo.record({
      userId: cmd.actorId,
      action: 'takedown',
      entityType: 'pantun_reply',
      entityId: cmd.replyId,
      oldData: { status: 'published' },
      newData: { status: 'taken_down' },
      requestId: cmd.requestId ?? null,
    });
    await clearSocialHashtags(this.hashtags, 'pantun_reply', cmd.replyId);
  }
}
