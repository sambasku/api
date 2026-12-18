import type {
  BekesahComment,
  BekesahCommentCard,
  BekesahCursor,
} from '../entities/bekesah.entity';

export interface CreateBekesahCommentInput {
  bekesahId: string;
  userId: string;
  body: string;
  bodyOriginal: string | null;
}

export interface BekesahCommentRepository {
  create(input: CreateBekesahCommentInput): Promise<BekesahCommentCard>;
  findById(id: string): Promise<BekesahComment | null>;
  listPublished(input: {
    bekesahId: string;
    viewerId: string | null;
    limit: number;
    cursor?: BekesahCursor;
  }): Promise<{ items: BekesahCommentCard[]; hasMore: boolean }>;
  markDeletedByAuthor(id: string, userId: string): Promise<boolean>;
}
