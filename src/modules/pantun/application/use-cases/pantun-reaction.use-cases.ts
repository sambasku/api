import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { PantunReactPushCooldownGate } from '@/modules/notification/application/use-cases/pantun-react-push-cooldown-gate';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import { NotFoundError } from '@/shared/errors/app-error';
import type { PantunReactionKind } from '@/shared/database/drizzle/schema/pantun-reactions.schema';
import type { PantunRepository } from '../../domain/repositories/pantun.repository';
import type {
  PantunReactionRepository,
  PantunReactionSummary,
  PantunReactionTarget,
  PantunReactor,
} from '../../domain/repositories/pantun-reaction.repository';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';

const KIND_LABEL: Record<PantunReactionKind, string> = {
  love: 'suka',
  haha: 'lucu',
  wow: 'kaget',
  sad: 'sedih',
  support: 'dukung',
};

const REACT_TITLE = 'Reaksi baru di pantun';

export interface PantunReactNotifyDeps {
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  userRepo?: Pick<UserRepository, 'findById'>;
  pushCooldown?: Pick<PantunReactPushCooldownGate, 'maySend' | 'touchAfterSend'>;
}

function reactionDedupeKey(
  userId: string,
  target: PantunReactionTarget,
): string {
  return `pantun_react:${userId}:${target.targetType}:${target.targetId}`;
}

function reactionPayload(
  kind: PantunReactionKind,
  target: PantunReactionTarget,
): string {
  const subject =
    target.targetType === 'pantun_reply' ? 'balasan pantun' : 'pantun';
  return `Bereaksi ${KIND_LABEL[kind]} pada ${subject}`;
}

type ResolvedTarget = {
  ownerId: string;
  /** Id pantun pembuka untuk deep link / activity target. */
  pantunId: string;
};

async function requirePublishedTarget(
  repo: PantunRepository,
  target: PantunReactionTarget,
): Promise<ResolvedTarget> {
  if (target.targetType === 'pantun') {
    const row = await repo.findById(target.targetId);
    if (!row || row.status !== 'published') {
      throw new NotFoundError('PANTUN_NOT_FOUND', 'Pantun tidak ditemukan');
    }
    return { ownerId: row.userId, pantunId: row.id };
  }

  const reply = await repo.findReplyById(target.targetId);
  if (!reply || reply.status !== 'published') {
    throw new NotFoundError('PANTUN_REPLY_NOT_FOUND', 'Balasan tidak ditemukan');
  }
  const parent = await repo.findById(reply.parentId);
  if (!parent || parent.status !== 'published') {
    throw new NotFoundError('PANTUN_NOT_FOUND', 'Pantun tidak ditemukan');
  }
  return { ownerId: reply.userId, pantunId: parent.id };
}

export class GetPantunReactionSummaryUseCase {
  constructor(
    private readonly pantunRepo: PantunRepository,
    private readonly reactions: PantunReactionRepository,
  ) {}

  async execute(input: {
    target: PantunReactionTarget;
    viewerUserId?: string | null;
  }): Promise<PantunReactionSummary> {
    await requirePublishedTarget(this.pantunRepo, input.target);
    return this.reactions.getSummary({
      target: input.target,
      viewerUserId: input.viewerUserId,
    });
  }
}

export class PutPantunReactionUseCase {
  constructor(
    private readonly pantunRepo: PantunRepository,
    private readonly reactions: PantunReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly notify: PantunReactNotifyDeps = {},
  ) {}

  async execute(input: {
    target: PantunReactionTarget;
    userId: string;
    kind: PantunReactionKind;
  }): Promise<PantunReactionSummary> {
    await assertCanContribute(input.userId);
    const resolved = await requirePublishedTarget(this.pantunRepo, input.target);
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
        kind: 'pantun_reacted',
        actorId: input.userId,
        targetId: resolved.pantunId,
        dedupeKey: reactionDedupeKey(input.userId, input.target),
        payload: reactionPayload(input.kind, input.target),
        hidden: false,
      });
      await this.notifyOwner({
        pantunId: resolved.pantunId,
        ownerId: resolved.ownerId,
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
    pantunId: string;
    ownerId: string;
    actorId: string;
    kind: PantunReactionKind;
    target: PantunReactionTarget;
  }): Promise<void> {
    const { inbox, notifyUser, userRepo, pushCooldown } = this.notify;
    if (!inbox && !notifyUser) return;
    if (input.ownerId === input.actorId) return;
    if (
      input.ownerId === ANONIM_USER_ID ||
      input.ownerId === CSV_IMPORTER_USER_ID
    ) {
      return;
    }

    try {
      let actorName = 'Seseorang';
      if (userRepo) {
        const actor = await userRepo.findById(input.actorId);
        if (actor) actorName = actor.displayName?.trim() || actor.username;
      }
      const subject =
        input.target.targetType === 'pantun_reply'
          ? 'balasan pantun kamu'
          : 'pantun kamu';
      const title = REACT_TITLE;
      const body = `${actorName} bereaksi ${KIND_LABEL[input.kind]} pada ${subject}`;
      if (inbox) {
        await inbox.execute({
          userId: input.ownerId,
          type: 'pantun_react',
          targetKind: 'pantun',
          targetId: input.pantunId,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: 'pantun',
          actionValue: input.pantunId,
        });
      }
      if (notifyUser) {
        const maySend =
          !pushCooldown || (await pushCooldown.maySend(input.ownerId));
        if (maySend) {
          await notifyUser.execute({
            userId: input.ownerId,
            title,
            body,
            actorId: input.actorId,
            data: {
              type: 'pantun_react',
              target_kind: 'pantun',
              target_id: input.pantunId,
              action_kind: 'pantun',
              action_value: input.pantunId,
            },
          });
          await pushCooldown?.touchAfterSend(input.ownerId);
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'pantun react notify failed',
          pantun_id: input.pantunId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class DeletePantunReactionUseCase {
  constructor(
    private readonly pantunRepo: PantunRepository,
    private readonly reactions: PantunReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    target: PantunReactionTarget;
    userId: string;
  }): Promise<PantunReactionSummary> {
    await assertCanContribute(input.userId);
    const resolved = await requirePublishedTarget(this.pantunRepo, input.target);
    const removed = await this.reactions.delete({
      target: input.target,
      userId: input.userId,
    });
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'pantun_reacted',
        actorId: input.userId,
        targetId: resolved.pantunId,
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

export class ListPantunReactorsUseCase {
  constructor(
    private readonly pantunRepo: PantunRepository,
    private readonly reactions: PantunReactionRepository,
  ) {}

  async execute(input: {
    target: PantunReactionTarget;
    viewerUserId: string;
    kind?: PantunReactionKind;
    limit?: number;
    cursor?: string;
  }): Promise<CursorPage<PantunReactor>> {
    await requirePublishedTarget(this.pantunRepo, input.target);
    return this.reactions.listReactors({
      target: input.target,
      kind: input.kind,
      limit: Math.min(Math.max(input.limit ?? 20, 1), 50),
      cursor: input.cursor,
      viewerUserId: input.viewerUserId,
    });
  }
}
