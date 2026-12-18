import type { BekesahCard } from '../../domain/entities/bekesah.entity';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { decodeBekesahCursor, encodeBekesahCursor } from '../utils/bekesah-cursor';

export interface BekesahPage {
  items: BekesahCard[];
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export class ListFollowingBekesahUseCase {
  constructor(private readonly repo: BekesahRepository) {}

  async execute(input: {
    viewerId: string;
    limit: number;
    cursor?: string;
  }): Promise<BekesahPage> {
    const page = await this.repo.listFollowing(
      input.viewerId,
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
