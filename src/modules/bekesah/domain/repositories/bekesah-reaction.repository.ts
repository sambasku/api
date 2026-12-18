import type {
  BekesahReactionKind,
  BekesahReactionTarget,
} from '@/shared/database/drizzle/schema/bekesah-reactions.schema';

export interface BekesahReactionSummary {
  countsByKind: Partial<Record<BekesahReactionKind, number>>;
  total: number;
  myKind: BekesahReactionKind | null;
}

export interface BekesahReactionRepository {
  getSummary(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    viewerUserId?: string | null;
  }): Promise<BekesahReactionSummary>;

  upsert(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    userId: string;
    kind: BekesahReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: BekesahReactionKind | null;
  }>;

  delete(input: {
    targetType: BekesahReactionTarget;
    targetId: string;
    userId: string;
  }): Promise<boolean>;
}
