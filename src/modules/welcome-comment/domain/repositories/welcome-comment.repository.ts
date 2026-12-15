import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { WelcomeComment } from '../entities/welcome-comment.entity';

export interface NewWelcomeCommentInput {
  joinedUserId: string;
  parentId: string | null;
  userId: string;
  body: string;
  bodyOriginal: string | null;
  stickerId: string | null;
}

export interface WelcomeCommentListFilter {
  status?: 'published';
  cursor?: string;
  limit: number;
  viewerId?: string | null;
}

export interface WelcomeCommentRepository {
  createComment(input: NewWelcomeCommentInput): Promise<WelcomeComment>;
  findCommentById(id: string): Promise<WelcomeComment | null>;
  listComments(
    joinedUserId: string,
    filter: WelcomeCommentListFilter,
  ): Promise<CursorPage<WelcomeComment>>;
  updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<WelcomeComment | null>;
  markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  takedownComment(id: string, actorId: string): Promise<boolean>;
  listCommentRevisions(
    commentId: string,
  ): Promise<Array<{ editorId: string; body: string; createdAt: Date }>>;
  listDistinctCommenterUserIds(joinedUserId: string): Promise<string[]>;
  /** true jika user target punya akun aktif (boleh disapa). */
  joinedUserExists(userId: string): Promise<boolean>;
  countPublishedByJoinedUser(joinedUserId: string): Promise<number>;
}
