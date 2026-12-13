import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ChatReactionKind } from '@/shared/database/drizzle/schema/chat-reactions.schema';

export interface ChatReactionSummary {
  countsByKind: Partial<Record<ChatReactionKind, number>>;
  total: number;
  myKind: ChatReactionKind | null;
}

/** Bentuk denorm untuk mirror Supabase (tanpa my_kind). */
export function chatReactionSummaryForMirror(
  summary: ChatReactionSummary,
): { counts_by_kind: Partial<Record<ChatReactionKind, number>>; total: number } {
  return {
    counts_by_kind: summary.countsByKind,
    total: summary.total,
  };
}

export function serializeChatReactionSummary(summary: ChatReactionSummary) {
  return {
    counts_by_kind: summary.countsByKind,
    total: summary.total,
    my_kind: summary.myKind,
  };
}

export interface ChatReactor {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  kind: ChatReactionKind;
  reactedAt: Date;
}

export interface ChatReactionRepository {
  getSummary(input: {
    messageId: string;
    viewerUserId?: string | null;
  }): Promise<ChatReactionSummary>;

  getSummariesMany(input: {
    messageIds: string[];
    viewerUserId?: string | null;
  }): Promise<Map<string, ChatReactionSummary>>;

  upsert(input: {
    messageId: string;
    userId: string;
    kind: ChatReactionKind;
  }): Promise<{ inserted: boolean; previousKind: ChatReactionKind | null }>;

  delete(input: { messageId: string; userId: string }): Promise<boolean>;

  listReactors(input: {
    messageId: string;
    kind?: ChatReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<ChatReactor>>;
}
