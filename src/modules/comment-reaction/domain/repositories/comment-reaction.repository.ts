import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  CommentReactionKind,
  CommentReactionTargetType,
} from '@/shared/database/drizzle/schema/comment-reactions.schema';

export interface CommentReactionTarget {
  targetType: CommentReactionTargetType;
  targetId: string;
}

export interface CommentReactionSummary {
  countsByKind: Partial<Record<CommentReactionKind, number>>;
  total: number;
  myKind: CommentReactionKind | null;
}

export interface CommentReactor {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  kind: CommentReactionKind;
  reactedAt: Date;
}

export function commentReactionTargetKey(t: CommentReactionTarget): string {
  return `${t.targetType}:${t.targetId}`;
}

export interface CommentReactionRepository {
  getSummary(input: {
    target: CommentReactionTarget;
    viewerUserId?: string | null;
  }): Promise<CommentReactionSummary>;

  /** Batch summaries - satu query counts + optional myKind. */
  getSummariesMany(input: {
    targets: CommentReactionTarget[];
    viewerUserId?: string | null;
  }): Promise<Map<string, CommentReactionSummary>>;

  upsert(input: {
    target: CommentReactionTarget;
    userId: string;
    kind: CommentReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: CommentReactionKind | null;
  }>;

  delete(input: {
    target: CommentReactionTarget;
    userId: string;
  }): Promise<boolean>;

  listReactors(input: {
    target: CommentReactionTarget;
    kind?: CommentReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<CommentReactor>>;
}
