import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { decodeBekesahCursor, encodeBekesahCursor } from '../utils/bekesah-cursor';
import type { BekesahPage } from './list-following-bekesah.use-case';

export class ListUserBekesahUseCase {
  constructor(
    private readonly repo: BekesahRepository,
    private readonly users: Pick<UserRepository, 'findByUsername'>,
    private readonly blocks: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  ) {}

  async execute(input: {
    username: string;
    viewerId: string | null;
    limit: number;
    cursor?: string;
  }): Promise<BekesahPage> {
    const user = await this.users.findByUsername(input.username);
    if (!user || !user.isActive || user.deletedAt) {
      throw new NotFoundError('USER_NOT_FOUND', 'Pengguna tidak ditemukan');
    }

    const viewerId = input.viewerId;
    if (viewerId && viewerId !== user.id && (await this.blocks.isBlockedEitherWay(viewerId, user.id))) {
      return { items: [], limit: input.limit, hasMore: false, nextCursor: null };
    }

    const page = await this.repo.listPublishedByUser(
      user.id,
      viewerId,
      input.limit,
      decodeBekesahCursor(input.cursor),
    );
    const last = page.items[page.items.length - 1];
    return {
      items: page.items,
      limit: input.limit,
      hasMore: page.hasMore,
      nextCursor:
        page.hasMore && last ? encodeBekesahCursor(last.createdAt, last.id) : null,
    };
  }
}
