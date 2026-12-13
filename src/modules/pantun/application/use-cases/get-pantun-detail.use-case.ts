import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import type { Pantun, PantunReply } from '../../domain/entities/pantun.entity';
import type { PantunRepository } from '../../domain/repositories/pantun.repository';
import type {
  PantunReactionRepository,
  PantunReactionSummary,
} from '../../domain/repositories/pantun-reaction.repository';
import { pantunReactionTargetKey } from '../../domain/repositories/pantun-reaction.repository';

export interface PantunReplyWithReactions extends PantunReply {
  reactionSummary: PantunReactionSummary;
}

export interface PantunWithReactions extends Pantun {
  reactionSummary: PantunReactionSummary;
}

/** @deprecated Alias selama transisi wire - prefer PantunWithReactions. */
export type PantunWithVotes = PantunWithReactions;
/** @deprecated Alias selama transisi wire - prefer PantunReplyWithReactions. */
export type PantunReplyWithVotes = PantunReplyWithReactions;

export interface GetPantunDetailResult {
  pantun: PantunWithReactions;
  replies: PantunReplyWithReactions[];
}

/**
 * Detail publik: pembuka + balasan. Reaction summary ditempel via
 * getSummariesMany batch (bukan N+1 per balasan).
 */
export class GetPantunDetailUseCase {
  constructor(
    private readonly repo: PantunRepository,
    private readonly reactionRepo: PantunReactionRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlocked'>,
  ) {}

  async execute(
    id: string,
    viewerId?: string | null,
  ): Promise<GetPantunDetailResult> {
    const pantun = await this.repo.findById(id);
    if (!pantun) {
      throw new NotFoundError('PANTUN_NOT_FOUND', 'Pantun tidak ditemukan');
    }

    if (
      viewerId &&
      this.userBlocks &&
      (await this.userBlocks.isBlocked(viewerId, pantun.userId))
    ) {
      throw new NotFoundError('PANTUN_NOT_FOUND', 'Pantun tidak ditemukan');
    }

    const replies = await this.repo.listReplies(id, viewerId);

    const summaries = await this.reactionRepo.getSummariesMany({
      targets: [
        { targetType: 'pantun', targetId: pantun.id },
        ...replies.map((r) => ({
          targetType: 'pantun_reply' as const,
          targetId: r.id,
        })),
      ],
      viewerUserId: viewerId,
    });

    const empty = {
      countsByKind: {},
      total: 0,
      myKind: null,
    } satisfies PantunReactionSummary;

    return {
      pantun: {
        ...pantun,
        reactionSummary:
          summaries.get(
            pantunReactionTargetKey({
              targetType: 'pantun',
              targetId: pantun.id,
            }),
          ) ?? empty,
      },
      replies: replies.map((r) => ({
        ...r,
        reactionSummary:
          summaries.get(
            pantunReactionTargetKey({
              targetType: 'pantun_reply',
              targetId: r.id,
            }),
          ) ?? empty,
      })),
    };
  }
}
