import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { assertNotBlockedInteraction } from '@/modules/user-block/application/assert-not-blocked-interaction';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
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
    }
    return this.reactions.getSummary({
      jinyeId: input.jinyeId,
      viewerUserId: input.userId,
    });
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