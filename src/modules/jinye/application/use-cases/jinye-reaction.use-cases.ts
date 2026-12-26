import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { JinyeReactPushCooldownGate } from '@/modules/notification/application/use-cases/jinye-react-push-cooldown-gate';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import { NotFoundError } from '@/shared/errors/app-error';
import type { JinyeReactionKind } from '@/shared/database/drizzle/schema/jinye-reactions.schema';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import type {
  JinyeReactionRepository,
  JinyeReactionSummary,
} from '../../domain/repositories/jinye-reaction.repository';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { JinyeReactor } from '../../domain/repositories/jinye-reaction.repository';

const KIND_LABEL: Record<JinyeReactionKind, string> = {
  love: 'suka',
  haha: 'lucu',
  wow: 'kaget',
  sad: 'sedih',
  support: 'dukung',
};

const REACT_TITLE = 'Reaksi baru di Jimu';

export interface JinyeReactNotifyDeps {
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  userRepo?: Pick<UserRepository, 'findById'>;
  pushCooldown?: Pick<JinyeReactPushCooldownGate, 'maySend' | 'touchAfterSend'>;
}

function reactionDedupeKey(userId: string, jinyeId: string): string {
  return `jinye_react:${userId}:${jinyeId}`;
}

function reactionPayload(kind: JinyeReactionKind): string {
  return `Bereaksi ${KIND_LABEL[kind]} pada Jinye`;
}

type JinyeLookup = Pick<JinyeRepository, 'findById'>;

async function requirePublishedJinye(
  repo: JinyeLookup,
  jinyeId: string,
  viewerId?: string | null,
  viewerIsAdmin?: boolean,
): Promise<{ userId: string }> {
  const row = await repo.findById(jinyeId);
  if (!row) {
    throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
  }
  if (row.status !== 'published') {
    const isOwner = viewerId != null && viewerId === row.userId;
    if (!isOwner && !viewerIsAdmin) {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
  }
  return { userId: row.userId };
}

export class GetJinyeReactionSummaryUseCase {
  constructor(
    private readonly jinyeRepo: JinyeLookup,
    private readonly reactions: JinyeReactionRepository,
  ) {}

  async execute(input: {
    jinyeId: string;
    viewerUserId?: string | null;
    viewerIsAdmin?: boolean;
  }): Promise<JinyeReactionSummary> {
    await requirePublishedJinye(
      this.jinyeRepo,
      input.jinyeId,
      input.viewerUserId,
      input.viewerIsAdmin,
    );
    return this.reactions.getSummary({
      jinyeId: input.jinyeId,
      viewerUserId: input.viewerUserId,
    });
  }
}

export class PutJinyeReactionUseCase {
  constructor(
    private readonly jinyeRepo: JinyeLookup,
    private readonly reactions: JinyeReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly notify: JinyeReactNotifyDeps = {},
  ) {}

  async execute(input: {
    jinyeId: string;
    userId: string;
    kind: JinyeReactionKind;
  }): Promise<JinyeReactionSummary> {
    await assertCanContribute(input.userId);
    const jinye = await requirePublishedJinye(this.jinyeRepo, input.jinyeId);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        input.userId,
        jinye.userId,
      );
    }
    const { inserted, previousKind } = await this.reactions.upsert({
      jinyeId: input.jinyeId,
      userId: input.userId,
      kind: input.kind,
    });
    const changed =
      inserted || (previousKind != null && previousKind !== input.kind);
    if (changed) {
      await this.activityEvents?.safe({
        kind: 'jinye_reacted',
        actorId: input.userId,
        targetId: input.jinyeId,
        dedupeKey: reactionDedupeKey(input.userId, input.jinyeId),
        payload: reactionPayload(input.kind),
        hidden: false,
      });
      await this.notifyOwner({
        jinyeId: input.jinyeId,
        ownerId: jinye.userId,
        actorId: input.userId,
        kind: input.kind,
      });
    }
    return this.reactions.getSummary({
      jinyeId: input.jinyeId,
      viewerUserId: input.userId,
    });
  }

  /** Best-effort: inbox selalu; push di-throttle per owner (channel jinye_react). */
  private async notifyOwner(input: {
    jinyeId: string;
    ownerId: string;
    actorId: string;
    kind: JinyeReactionKind;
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
      const title = REACT_TITLE;
      const body = `${actorName} bereaksi ${KIND_LABEL[input.kind]} pada Jimu`;
      if (inbox) {
        await inbox.execute({
          userId: input.ownerId,
          type: 'jinye_react',
          targetKind: 'jinye',
          targetId: input.jinyeId,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: 'jinye',
          actionValue: input.jinyeId,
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
              type: 'jinye_react',
              target_kind: 'jinye',
              target_id: input.jinyeId,
              action_kind: 'jinye',
              action_value: input.jinyeId,
            },
          });
          await pushCooldown?.touchAfterSend(input.ownerId);
        } else {
          // Cooldown: inbox sudah ditulis, push ditahan.
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'jinye react notify failed',
          jinye_id: input.jinyeId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class DeleteJinyeReactionUseCase {
  constructor(
    private readonly jinyeRepo: JinyeLookup,
    private readonly reactions: JinyeReactionRepository,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    jinyeId: string;
    userId: string;
  }): Promise<JinyeReactionSummary> {
    await assertCanContribute(input.userId);
    await requirePublishedJinye(this.jinyeRepo, input.jinyeId);
    const removed = await this.reactions.delete({
      jinyeId: input.jinyeId,
      userId: input.userId,
    });
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'jinye_reacted',
        actorId: input.userId,
        targetId: input.jinyeId,
        dedupeKey: reactionDedupeKey(input.userId, input.jinyeId),
        hidden: true,
      });
    }
    return this.reactions.getSummary({
      jinyeId: input.jinyeId,
      viewerUserId: input.userId,
    });
  }
}

export class ListJinyeReactorsUseCase {
  constructor(
    private readonly jinyeRepo: JinyeLookup,
    private readonly reactions: JinyeReactionRepository,
  ) {}

  async execute(input: {
    jinyeId: string;
    viewerUserId: string;
    kind?: JinyeReactionKind;
    limit?: number;
    cursor?: string;
    viewerIsAdmin?: boolean;
  }): Promise<CursorPage<JinyeReactor>> {
    await requirePublishedJinye(
      this.jinyeRepo,
      input.jinyeId,
      input.viewerUserId,
      input.viewerIsAdmin,
    );
    return this.reactions.listReactors({
      jinyeId: input.jinyeId,
      kind: input.kind,
      limit: Math.min(Math.max(input.limit ?? 20, 1), 50),
      cursor: input.cursor,
      viewerUserId: input.viewerUserId,
    });
  }
}