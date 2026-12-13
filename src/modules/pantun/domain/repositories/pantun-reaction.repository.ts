import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  PantunReactionKind,
  PantunReactionTargetType,
} from '@/shared/database/drizzle/schema/pantun-reactions.schema';

export interface PantunReactionTarget {
  targetType: PantunReactionTargetType;
  targetId: string;
}

export interface PantunReactionSummary {
  countsByKind: Partial<Record<PantunReactionKind, number>>;
  total: number;
  myKind: PantunReactionKind | null;
}

export interface PantunReactor {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  kind: PantunReactionKind;
  reactedAt: Date;
}

export function pantunReactionTargetKey(t: PantunReactionTarget): string {
  return `${t.targetType}:${t.targetId}`;
}

export interface PantunReactionRepository {
  getSummary(input: {
    target: PantunReactionTarget;
    viewerUserId?: string | null;
  }): Promise<PantunReactionSummary>;

  /** Batch summaries - satu query counts + optional myKind. */
  getSummariesMany(input: {
    targets: PantunReactionTarget[];
    viewerUserId?: string | null;
  }): Promise<Map<string, PantunReactionSummary>>;

  upsert(input: {
    target: PantunReactionTarget;
    userId: string;
    kind: PantunReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: PantunReactionKind | null;
  }>;

  delete(input: {
    target: PantunReactionTarget;
    userId: string;
  }): Promise<boolean>;

  listReactors(input: {
    target: PantunReactionTarget;
    kind?: PantunReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<PantunReactor>>;
}
