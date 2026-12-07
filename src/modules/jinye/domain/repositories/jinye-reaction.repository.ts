import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { JinyeReactionKind } from '@/shared/database/drizzle/schema/jinye-reactions.schema';

export interface JinyeReactionSummary {
  countsByKind: Partial<Record<JinyeReactionKind, number>>;
  total: number;
  myKind: JinyeReactionKind | null;
}

export interface JinyeReactor {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  kind: JinyeReactionKind;
  reactedAt: Date;
}

export interface JinyeReactionRepository {
  getSummary(input: {
    jinyeId: string;
    viewerUserId?: string | null;
  }): Promise<JinyeReactionSummary>;

  upsert(input: {
    jinyeId: string;
    userId: string;
    kind: JinyeReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: JinyeReactionKind | null;
  }>;

  delete(input: {
    jinyeId: string;
    userId: string;
  }): Promise<boolean>;

  listReactors(input: {
    jinyeId: string;
    kind?: JinyeReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<JinyeReactor>>;
}