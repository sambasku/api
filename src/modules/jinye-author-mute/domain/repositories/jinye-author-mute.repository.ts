import type { JinyeAuthorMute } from '../entities/jinye-author-mute.entity';

export interface JinyeAuthorMuteRepository {
  create(muterId: string, mutedId: string): Promise<JinyeAuthorMute>;
  delete(muterId: string, mutedId: string): Promise<boolean>;
  /** true bila muter memute muted (satu arah). */
  isMuted(muterId: string, mutedId: string): Promise<boolean>;
  listByMuter(
    muterId: string,
    limit: number,
    cursor?: string,
  ): Promise<{
    items: JinyeAuthorMute[];
    nextCursor: string | null;
    hasMore: boolean;
  }>;
}
