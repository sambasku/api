import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type {
  NotificationActionKind,
  NotificationTargetKind,
} from '@/modules/notification/domain/entities/notification.entity';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { CommentReactionKind } from '@/shared/database/drizzle/schema/comment-reactions.schema';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  CommentReactionRepository,
  CommentReactionSummary,
  CommentReactionTarget,
  CommentReactor,
} from '../../domain/repositories/comment-reaction.repository';
import type {
  CommentReactionTargetResolver,
  ResolvedCommentReactionTarget,
} from '../resolve-comment-reaction-target';

function asNotifKind(kind: string): NotificationTargetKind & NotificationActionKind {
  return kind as NotificationTargetKind & NotificationActionKind;
}

const KIND_LABEL: Record<CommentReactionKind, string> = {
  love: 'suka',
  haha: 'lucu',
  wow: 'kaget',
  sad: 'sedih',
  support: 'dukung',
};

const REACT_TITLE = 'Reaksi baru di komentar';

export interface CommentReactNotifyDeps {
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  userRepo?: Pick<UserRepository, 'findById'>;
}

function reactionDedupeKey(
  userId: string,
  target: CommentReactionTarget,
): string {
  return `comment_react:${userId}:${target.targetType}:${target.targetId}`;
}

function reactionPayload(kind: CommentReactionKind): string {
  return `Bereaksi ${KIND_LABEL[kind]} pada komentar`;
}

export class GetCommentReactionSummaryUseCase {
  constructor(
    private readonly resolver: CommentReactionTargetResolver,
    private readonly reactions: CommentReactionRepository,
  ) {}

  async execute(input: {
    target: CommentReactionTarget;
    viewerUserId?: string | null;
  }): Promise<CommentReactionSummary> {
    await this.resolver.execute(input.target);
    return this.reactions.getSummary({
      target: input.target,
      viewerUserId: input.viewerUserId,
    });
  }
}

export class PutCommentReactionUseCase {
  constructor(
    private readonly resolver: CommentReactionTargetResolver,
    private readonly reactions: CommentReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly notify: CommentReactNotifyDeps = {},
  ) {}

  async execute(input: {
    target: CommentReactionTarget;
    userId: string;
    kind: CommentReactionKind;
  }): Promise<CommentReactionSummary> {
    await assertCanContribute(input.userId);
    const resolved = await this.resolver.execute(input.target);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        input.userId,
        resolved.ownerId,
      );
    }
    const { inserted, previousKind } = await this.reactions.upsert({
      target: input.target,
      userId: input.userId,
      kind: input.kind,
    });
    const changed =
      inserted || (previousKind != null && previousKind !== input.kind);
    if (changed) {
      await this.activityEvents?.safe({
        kind: 'comment_reacted',
        actorId: input.userId,
        targetId: input.target.targetId,
        dedupeKey: reactionDedupeKey(input.userId, input.target),
        payload: reactionPayload(input.kind),
        hidden: false,
      });
      await this.notifyOwner({
        resolved,
        actorId: input.userId,
        kind: input.kind,
        target: input.target,
      });
    }
    return this.reactions.getSummary({
      target: input.target,
      viewerUserId: input.userId,
    });
  }

  private async notifyOwner(input: {
    resolved: ResolvedCommentReactionTarget;
    actorId: string;
    kind: CommentReactionKind;
    target: CommentReactionTarget;
  }): Promise<void> {
    const { inbox, notifyUser, userRepo } = this.notify;
    if (!inbox && !notifyUser) return;
    const ownerId = input.resolved.ownerId;
    if (ownerId === input.actorId) return;
    if (ownerId === ANONIM_USER_ID || ownerId === CSV_IMPORTER_USER_ID) return;

    try {
      let actorName = 'Seseorang';
      if (userRepo) {
        const actor = await userRepo.findById(input.actorId);
        if (actor) actorName = actor.displayName?.trim() || actor.username;
      }
      const title = REACT_TITLE;
      const body = `${actorName} bereaksi ${KIND_LABEL[input.kind]} pada komentar kamu`;
      if (inbox) {
        await inbox.execute({
          userId: ownerId,
          type: 'comment_react',
          targetKind: 'comment',
          targetId: input.target.targetId,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: asNotifKind(input.resolved.actionKind),
          actionValue: input.resolved.parentId,
        });
      }
      if (notifyUser) {
        await notifyUser.execute({
          userId: ownerId,
          title,
          body,
          actorId: input.actorId,
          data: {
            type: 'comment_react',
            target_kind: input.target.targetType,
            target_id: input.target.targetId,
            action_kind: input.resolved.actionKind,
            action_value: input.resolved.parentId,
          },
        });
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'comment react notify failed',
          comment_id: input.target.targetId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class DeleteCommentReactionUseCase {
  constructor(
    private readonly resolver: CommentReactionTargetResolver,
    private readonly reactions: CommentReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    target: CommentReactionTarget;
    userId: string;
  }): Promise<CommentReactionSummary> {
    await assertCanContribute(input.userId);
    await this.resolver.execute(input.target);
    const removed = await this.reactions.delete({
      target: input.target,
      userId: input.userId,
    });
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'comment_reacted',
        actorId: input.userId,
        targetId: input.target.targetId,
        dedupeKey: reactionDedupeKey(input.userId, input.target),
        hidden: true,
      });
    }
    return this.reactions.getSummary({
      target: input.target,
      viewerUserId: input.userId,
    });
  }
}

export class ListCommentReactorsUseCase {
  constructor(
    private readonly resolver: CommentReactionTargetResolver,
    private readonly reactions: CommentReactionRepository,
  ) {}

  async execute(input: {
    target: CommentReactionTarget;
    viewerUserId: string;
    kind?: CommentReactionKind;
    limit?: number;
    cursor?: string;
  }): Promise<CursorPage<CommentReactor>> {
    await this.resolver.execute(input.target);
    return this.reactions.listReactors({
      target: input.target,
      kind: input.kind,
      limit: input.limit ?? 20,
      cursor: input.cursor,
      viewerUserId: input.viewerUserId,
    });
  }
}
