import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { commentFeedPayload } from '@/modules/activity/application/utils/activity-body-snippet';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ValidationError } from '@/shared/errors/app-error';
import { assertUgcTextQualityWithStrike } from '@/shared/moderation/assert-ugc-text-quality-with-strike';
import type { RecordAbuseSignalUseCase } from '@/shared/moderation/record-abuse-signal.use-case';
import {
  BEKESAH_COMMENT_MAX,
  type BekesahCommentCard,
} from '../../domain/entities/bekesah.entity';
import type { BekesahCommentRepository } from '../../domain/repositories/bekesah-comment.repository';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { requirePublishedBekesah } from '../utils/require-published-bekesah';

export class CreateBekesahCommentUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'findById' | 'adjustCount'>,
    private readonly comments: BekesahCommentRepository,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
    private readonly blocklistRepo: Pick<CommentBlocklistRepository, 'listAllActiveWords'>,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: {
      safe: (cmd: {
        kind: 'bekesah_comment_created';
        actorId: string;
        targetId: string;
        dedupeKey: string;
        payload?: string | null;
      }) => Promise<void>;
    },
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  ) {}

  async execute(cmd: {
    bekesahId: string;
    userId: string;
    body?: string | null;
    requestId?: string | null;
  }): Promise<BekesahCommentCard> {
    await assertCanContribute(cmd.userId);
    const post = await requirePublishedBekesah(this.posts, cmd.bekesahId);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(this.userBlocks, cmd.userId, post.userId);
    }

    const raw = (cmd.body ?? '').trim();
    if (!raw) {
      throw new ValidationError([
        { field: 'body', message: 'Isi komentar dulu ya.' },
      ]);
    }
    if (raw.length > BEKESAH_COMMENT_MAX) {
      throw new ValidationError([
        {
          field: 'body',
          message: `Komentar maksimal ${BEKESAH_COMMENT_MAX} karakter.`,
        },
      ]);
    }

    const quality = await assertUgcTextQualityWithStrike(raw, {
      userId: cmd.userId,
      abuse: this.abuse,
      entityType: 'bekesah_comment',
      requestId: cmd.requestId,
      field: 'body',
      minMeaningfulChars: 1,
    });
    const blocked = await this.blocklistRepo.listAllActiveWords();
    const filtered = applyBlocklistFilter(quality, blocked);
    const created = await this.comments.create({
      bekesahId: cmd.bekesahId,
      userId: cmd.userId,
      body: filtered,
      bodyOriginal: filtered === quality ? null : quality,
    });
    await this.posts.adjustCount(cmd.bekesahId, 'comment', 1);

    await this.auditRepo.record({
      userId: cmd.userId,
      action: 'create',
      entityType: 'bekesah_comment',
      entityId: created.id,
      newData: { bekesah_id: cmd.bekesahId },
      requestId: cmd.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'bekesah_comment_created',
      actorId: cmd.userId,
      targetId: created.id,
      dedupeKey: `bekesah_comment:${created.id}`,
      payload: commentFeedPayload({ body: created.body }),
    });
    return created;
  }
}
