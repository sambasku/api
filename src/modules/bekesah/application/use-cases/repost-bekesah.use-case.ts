import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from '@/shared/errors/app-error';
import type { BekesahCard } from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { requirePublishedBekesah } from '../utils/require-published-bekesah';

/** Repost polos. Tidak makan kuota 10/jam. Depth max 1. */
export class RepostBekesahUseCase {
  constructor(
    private readonly repo: Pick<
      BekesahRepository,
      'findById' | 'findPlainRepostByUser' | 'createRepost' | 'adjustCount'
    >,
    private readonly auditRepo: Pick<AuditLogRepository, 'record'>,
    private readonly activityEvents?: {
      safe: (cmd: {
        kind: 'bekesah_reposted';
        actorId: string;
        targetId: string;
        dedupeKey: string;
        payload?: string | null;
      }) => Promise<void>;
    },
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  ) {}

  async execute(input: {
    bekesahId: string;
    userId: string;
    requestId?: string | null;
  }): Promise<BekesahCard> {
    await assertCanContribute(input.userId);
    const original = await requirePublishedBekesah(this.repo, input.bekesahId);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        input.userId,
        original.userId,
      );
    }
    if (original.repostOfId) {
      throw new ValidationError([
        {
          field: 'id',
          message: 'Tidak bisa merepost konten yang sudah berupa repost.',
        },
      ]);
    }
    if (original.userId === input.userId) {
      throw new ForbiddenError(
        'CANNOT_REPOST_OWN',
        'Tidak perlu merepost Bekesah milik sendiri.',
      );
    }
    const existing = await this.repo.findPlainRepostByUser(original.id, input.userId);
    if (existing) {
      throw new ConflictError(
        'ALREADY_REPOSTED',
        'Kamu sudah merepost Bekesah ini. Batalkan dulu kalau mau mengulang.',
      );
    }

    const created = await this.repo.createRepost({
      userId: input.userId,
      repostOfId: original.id,
    });
    await this.repo.adjustCount(original.id, 'repost', 1);
    await this.auditRepo.record({
      userId: input.userId,
      action: 'create',
      entityType: 'bekesah',
      entityId: created.id,
      newData: { kind: 'repost', original_id: original.id },
      requestId: input.requestId ?? null,
    });
    await this.activityEvents?.safe({
      kind: 'bekesah_reposted',
      actorId: input.userId,
      targetId: created.id,
      dedupeKey: `bekesah_repost:${input.userId}:${original.id}`,
      payload: 'Membagikan ulang Bekesah',
    });
    return created;
  }
}
