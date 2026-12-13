import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { PantunListFilter } from '../../domain/entities/pantun.entity';
import type { PantunRepository } from '../../domain/repositories/pantun.repository';
import type { PantunReactionRepository } from '../../domain/repositories/pantun-reaction.repository';
import { pantunReactionTargetKey } from '../../domain/repositories/pantun-reaction.repository';
import type { PantunWithReactions } from './get-pantun-detail.use-case';

/**
 * Feed pantun tayang. Reaction summary ditempel via getSummariesMany -
 * satu/dua query tambahan per halaman, bukan per baris (AGENTS.md #26).
 */
export class ListPublishedPantunsUseCase {
  constructor(
    private readonly repo: PantunRepository,
    private readonly reactionRepo: PantunReactionRepository,
  ) {}

  async execute(
    filter: PantunListFilter,
  ): Promise<CursorPage<PantunWithReactions>> {
    const page = await this.repo.list({ ...filter, status: 'published' });
    if (page.items.length === 0) {
      return { ...page, items: [] };
    }

    const summaries = await this.reactionRepo.getSummariesMany({
      targets: page.items.map((p) => ({
        targetType: 'pantun' as const,
        targetId: p.id,
      })),
      viewerUserId: filter.viewerId,
    });

    const empty = { countsByKind: {}, total: 0, myKind: null };

    return {
      ...page,
      items: page.items.map((p) => ({
        ...p,
        reactionSummary:
          summaries.get(
            pantunReactionTargetKey({ targetType: 'pantun', targetId: p.id }),
          ) ?? empty,
      })),
    };
  }
}
