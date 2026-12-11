import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { VoteRepository } from '@/modules/vote/domain/repositories/vote.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import type {
  Discussion,
  DiscussionReply,
} from '../../domain/entities/discussion.entity';
import type { DiscussionRepository } from '../../domain/repositories/discussion.repository';

export interface DiscussionReplyWithVotes extends DiscussionReply {
  upvotes: number;
  downvotes: number;
}

export interface DiscussionWithUpvotes extends Discussion {
  upvotes: number;
}

export interface GetDiscussionDetailResult {
  discussion: DiscussionWithUpvotes;
  replies: DiscussionReplyWithVotes[];
}

/**
 * Detail publik: published untuk semua; owner boleh lihat pending/rejected/taken_down sendiri.
 * Admin memakai endpoint terpisah.
 *
 * Vote: pertanyaan = upvotes saja (upvote-only); balasan = up+down.
 * Urutan reply: created_at naik, seri dipecah id naik.
 * Sematan dan skor vote tidak mengubah posisi.
 */
export class GetDiscussionDetailUseCase {
  constructor(
    private readonly repo: DiscussionRepository,
    private readonly voteRepo: VoteRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlocked'>,
  ) {}

  async execute(input: {
    id: string;
    viewerUserId?: string | null;
    /** true = antrean admin, tampilkan semua status */
    asAdmin?: boolean;
  }): Promise<GetDiscussionDetailResult> {
    const help = await this.repo.findById(input.id);
    if (!help) {
      throw new NotFoundError('DISCUSSION_NOT_FOUND', 'Diskusi tidak ditemukan');
    }

    if (!input.asAdmin) {
      const isOwner = input.viewerUserId != null && help.userId === input.viewerUserId;
      if (help.status !== 'published' && !isOwner) {
        throw new NotFoundError('DISCUSSION_NOT_FOUND', 'Diskusi tidak ditemukan');
      }
      if (
        input.viewerUserId &&
        this.userBlocks &&
        (await this.userBlocks.isBlocked(input.viewerUserId, help.userId))
      ) {
        throw new NotFoundError('DISCUSSION_NOT_FOUND', 'Diskusi tidak ditemukan');
      }
    }

    const isOwner =
      input.viewerUserId != null && help.userId === input.viewerUserId;
    // Balasan tetap dibaca untuk owner saat OP re-queue / cabut (#202).
    const rawReplies =
      help.status === 'published' ||
      input.asAdmin ||
      (isOwner &&
        (help.status === 'pending_review' || help.status === 'deleted_by_author'))
        ? await this.repo.listReplies(help.id, input.asAdmin ? null : input.viewerUserId)
        : [];

    const voteTargets = [
      { entityType: 'discussion' as const, entityId: help.id },
      ...rawReplies.map((r) => ({
        entityType: 'discussion_reply' as const,
        entityId: r.id,
      })),
    ];
    const counts = await this.voteRepo.countMany(voteTargets);

    const helpVotes = counts.get(`discussion:${help.id}`) ?? {
      upvotes: 0,
      downvotes: 0,
    };

    const withVotes: DiscussionReplyWithVotes[] = rawReplies.map((r) => {
      const v = counts.get(`discussion_reply:${r.id}`) ?? {
        upvotes: 0,
        downvotes: 0,
      };
      return { ...r, upvotes: v.upvotes, downvotes: v.downvotes };
    });

    withVotes.sort((a, b) => {
      const timeCmp = a.createdAt.getTime() - b.createdAt.getTime();
      if (timeCmp !== 0) return timeCmp;
      return a.id.localeCompare(b.id);
    });

    return {
      discussion: { ...help, upvotes: helpVotes.upvotes },
      replies: withVotes,
    };
  }
}
