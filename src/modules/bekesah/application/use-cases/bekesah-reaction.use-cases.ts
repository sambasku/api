import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { NotFoundError } from '@/shared/errors/app-error';
import type {
  BekesahReactionKind,
  BekesahReactionTarget,
} from '@/shared/database/drizzle/schema/bekesah-reactions.schema';
import type { BekesahCommentRepository } from '../../domain/repositories/bekesah-comment.repository';
import type {
  BekesahReactionRepository,
  BekesahReactionSummary,
} from '../../domain/repositories/bekesah-reaction.repository';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { requirePublishedBekesah } from '../utils/require-published-bekesah';

const KIND_LABEL: Record<BekesahReactionKind, string> = {
  love: 'suka',
  haha: 'lucu',
  wow: 'kaget',
  sad: 'sedih',
  support: 'dukung',
};

function reactionDedupeKey(
  userId: string,
  targetType: BekesahReactionTarget,
  targetId: string,
): string {
  return targetType === 'bekesah_comment'
    ? `bekesah_comment_react:${userId}:${targetId}`
    : `bekesah_react:${userId}:${targetId}`;
}

function reactionPayload(
  kind: BekesahReactionKind,
  targetType: BekesahReactionTarget,
): string {
  const label = KIND_LABEL[kind];
  return targetType === 'bekesah_comment'
    ? `Bereaksi ${label} pada komentar Bekesah`
    : `Bereaksi ${label} pada Bekesah`;
}

type ActivitySafe = {
  safe: (cmd: {
    kind: 'bekesah_reacted';
    actorId: string;
    targetId: string;
    dedupeKey: string;
    payload?: string | null;
    hidden?: boolean;
  }) => Promise<void>;
};

export class GetBekesahReactionSummaryUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'findVisibleById'>,
    private readonly comments: Pick<BekesahCommentRepository, 'findById'>,
    private readonly reactions: BekesahReactionRepository,
  ) {}

  async execute(input: {
    bekesahId: string;
    commentId?: string | null;
    viewerUserId?: string | null;
  }): Promise<BekesahReactionSummary> {
    const post = await this.posts.findVisibleById(
      input.bekesahId,
      input.viewerUserId ?? null,
    );
    if (!post) {
      throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
    }
    const target = await resolveTarget(this.comments, input.bekesahId, input.commentId);
    return this.reactions.getSummary({
      targetType: target.targetType,
      targetId: target.targetId,
      viewerUserId: input.viewerUserId,
    });
  }
}

export class PutBekesahReactionUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'findById' | 'adjustCount'>,
    private readonly comments: Pick<BekesahCommentRepository, 'findById'>,
    private readonly reactions: BekesahReactionRepository,
    private readonly activityEvents?: ActivitySafe,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  ) {}

  async execute(input: {
    bekesahId: string;
    commentId?: string | null;
    userId: string;
    kind: BekesahReactionKind;
  }): Promise<BekesahReactionSummary> {
    await assertCanContribute(input.userId);
    const post = await requirePublishedBekesah(this.posts, input.bekesahId);
    const target = await resolveTarget(this.comments, input.bekesahId, input.commentId);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(this.userBlocks, input.userId, post.userId);
      if (target.targetType === 'bekesah_comment') {
        await assertNotBlockedInteraction(this.userBlocks, input.userId, target.ownerId);
      }
    }
    const { inserted, previousKind } = await this.reactions.upsert({
      targetType: target.targetType,
      targetId: target.targetId,
      userId: input.userId,
      kind: input.kind,
    });
    const changed = inserted || (previousKind != null && previousKind !== input.kind);
    if (inserted && target.targetType === 'bekesah') {
      await this.posts.adjustCount(input.bekesahId, 'reaction', 1);
    }
    if (changed) {
      await this.activityEvents?.safe({
        kind: 'bekesah_reacted',
        actorId: input.userId,
        targetId: target.targetId,
        dedupeKey: reactionDedupeKey(input.userId, target.targetType, target.targetId),
        payload: reactionPayload(input.kind, target.targetType),
        hidden: false,
      });
    }
    return this.reactions.getSummary({
      targetType: target.targetType,
      targetId: target.targetId,
      viewerUserId: input.userId,
    });
  }
}

export class DeleteBekesahReactionUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'findById' | 'adjustCount'>,
    private readonly comments: Pick<BekesahCommentRepository, 'findById'>,
    private readonly reactions: BekesahReactionRepository,
    private readonly activityEvents?: ActivitySafe,
  ) {}

  async execute(input: {
    bekesahId: string;
    commentId?: string | null;
    userId: string;
  }): Promise<BekesahReactionSummary> {
    await assertCanContribute(input.userId);
    await requirePublishedBekesah(this.posts, input.bekesahId);
    const target = await resolveTarget(this.comments, input.bekesahId, input.commentId);
    const removed = await this.reactions.delete({
      targetType: target.targetType,
      targetId: target.targetId,
      userId: input.userId,
    });
    if (removed && target.targetType === 'bekesah') {
      await this.posts.adjustCount(input.bekesahId, 'reaction', -1);
    }
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'bekesah_reacted',
        actorId: input.userId,
        targetId: target.targetId,
        dedupeKey: reactionDedupeKey(input.userId, target.targetType, target.targetId),
        hidden: true,
      });
    }
    return this.reactions.getSummary({
      targetType: target.targetType,
      targetId: target.targetId,
      viewerUserId: input.userId,
    });
  }
}

async function resolveTarget(
  comments: Pick<BekesahCommentRepository, 'findById'>,
  bekesahId: string,
  commentId?: string | null,
): Promise<{
  targetType: BekesahReactionTarget;
  targetId: string;
  ownerId: string;
}> {
  if (!commentId) {
    return { targetType: 'bekesah', targetId: bekesahId, ownerId: '' };
  }
  const comment = await comments.findById(commentId);
  if (!comment || comment.bekesahId !== bekesahId || comment.status !== 'published') {
    throw new NotFoundError('BEKESAH_COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
  }
  return {
    targetType: 'bekesah_comment',
    targetId: comment.id,
    ownerId: comment.userId,
  };
}
