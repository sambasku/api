import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { ChatReactionKind } from '@/shared/database/drizzle/schema/chat-reactions.schema';
import { NotFoundError, ValidationError } from '@/shared/errors/app-error';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ChatRepository } from '../../domain/repositories/chat.repository';
import type {
  ChatReactionRepository,
  ChatReactionSummary,
  ChatReactor,
} from '../../domain/repositories/chat-reaction.repository';
import {
  chatReactionSummaryForMirror,
} from '../../domain/repositories/chat-reaction.repository';
import type { ChatSupabaseMirror } from '../../infrastructure/chat-supabase-mirror';

const KIND_LABEL: Record<ChatReactionKind, string> = {
  love: 'suka',
  haha: 'lucu',
  wow: 'kaget',
  sad: 'sedih',
  support: 'dukung',
};

const REACT_TITLE = 'Reaksi baru di chat';

const REACTABLE_KINDS = new Set(['text', 'sticker', 'voice_note']);

export interface ChatReactNotifyDeps {
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  userRepo?: Pick<UserRepository, 'findById'>;
}

function reactionDedupeKey(userId: string, messageId: string): string {
  return `chat_react:${userId}:${messageId}`;
}

function reactionPayload(kind: ChatReactionKind): string {
  return `Bereaksi ${KIND_LABEL[kind]} di chat`;
}

async function requireReactableMessage(
  chatRepo: ChatRepository,
  messageId: string,
) {
  const msg = await chatRepo.findById(messageId);
  if (!msg || msg.deletedAt) {
    throw new NotFoundError(
      'CHAT_MESSAGE_NOT_FOUND',
      'Pesan chat tidak ditemukan',
    );
  }
  if (!REACTABLE_KINDS.has(msg.kind)) {
    throw new ValidationError([
      {
        field: 'id',
        message: 'Pesan sistem tidak bisa diberi reaksi',
      },
    ]);
  }
  return msg;
}

export class PutChatReactionUseCase {
  constructor(
    private readonly chatRepo: ChatRepository,
    private readonly reactions: ChatReactionRepository,
    private readonly mirror: Pick<ChatSupabaseMirror, 'patchReactionSummary'>,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly notify: ChatReactNotifyDeps = {},
  ) {}

  async execute(input: {
    messageId: string;
    userId: string;
    kind: ChatReactionKind;
  }): Promise<ChatReactionSummary> {
    await assertCanContribute(input.userId);
    const msg = await requireReactableMessage(this.chatRepo, input.messageId);
    if (this.userBlocks) {
      await assertNotBlockedInteraction(
        this.userBlocks,
        input.userId,
        msg.userId,
      );
    }
    const { inserted, previousKind } = await this.reactions.upsert({
      messageId: input.messageId,
      userId: input.userId,
      kind: input.kind,
    });
    const changed =
      inserted || (previousKind != null && previousKind !== input.kind);
    const summary = await this.reactions.getSummary({
      messageId: input.messageId,
      viewerUserId: input.userId,
    });
    // Same-kind tap: jangan mirror ulang (Supabase) / tulis side-effect.
    if (!changed) return summary;
    await this.mirror.patchReactionSummary(
      input.messageId,
      chatReactionSummaryForMirror(summary),
    );
    await this.activityEvents?.safe({
      kind: 'chat_reacted',
      actorId: input.userId,
      targetId: input.messageId,
      dedupeKey: reactionDedupeKey(input.userId, input.messageId),
      payload: reactionPayload(input.kind),
      hidden: false,
    });
    await this.notifyOwner({
      ownerId: msg.userId,
      actorId: input.userId,
      kind: input.kind,
      messageId: input.messageId,
    });
    return summary;
  }

  private async notifyOwner(input: {
    ownerId: string;
    actorId: string;
    kind: ChatReactionKind;
    messageId: string;
  }): Promise<void> {
    const { inbox, notifyUser, userRepo } = this.notify;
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
      const body = `${actorName} bereaksi ${KIND_LABEL[input.kind]} pada pesan chat kamu`;
      if (inbox) {
        await inbox.execute({
          userId: input.ownerId,
          type: 'chat_react',
          targetKind: 'chat',
          targetId: input.messageId,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: 'chat',
          actionValue: input.messageId,
        });
      }
      if (notifyUser) {
        await notifyUser.execute({
          userId: input.ownerId,
          title,
          body,
          actorId: input.actorId,
          data: {
            type: 'chat_react',
            target_kind: 'chat',
            target_id: input.messageId,
            action_kind: 'chat',
            action_value: input.messageId,
          },
        });
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'chat react notify failed',
          message_id: input.messageId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class DeleteChatReactionUseCase {
  constructor(
    private readonly chatRepo: ChatRepository,
    private readonly reactions: ChatReactionRepository,
    private readonly mirror: Pick<ChatSupabaseMirror, 'patchReactionSummary'>,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    messageId: string;
    userId: string;
  }): Promise<ChatReactionSummary> {
    await assertCanContribute(input.userId);
    await requireReactableMessage(this.chatRepo, input.messageId);
    const removed = await this.reactions.delete({
      messageId: input.messageId,
      userId: input.userId,
    });
    const summary = await this.reactions.getSummary({
      messageId: input.messageId,
      viewerUserId: input.userId,
    });
    await this.mirror.patchReactionSummary(
      input.messageId,
      chatReactionSummaryForMirror(summary),
    );
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'chat_reacted',
        actorId: input.userId,
        targetId: input.messageId,
        dedupeKey: reactionDedupeKey(input.userId, input.messageId),
        hidden: true,
      });
    }
    return summary;
  }
}

export class ListChatReactorsUseCase {
  constructor(
    private readonly chatRepo: ChatRepository,
    private readonly reactions: ChatReactionRepository,
  ) {}

  async execute(input: {
    messageId: string;
    viewerUserId: string;
    kind?: ChatReactionKind;
    limit?: number;
    cursor?: string;
  }): Promise<CursorPage<ChatReactor>> {
    await requireReactableMessage(this.chatRepo, input.messageId);
    return this.reactions.listReactors({
      messageId: input.messageId,
      kind: input.kind,
      limit: Math.min(Math.max(input.limit ?? 20, 1), 50),
      cursor: input.cursor,
      viewerUserId: input.viewerUserId,
    });
  }
}
