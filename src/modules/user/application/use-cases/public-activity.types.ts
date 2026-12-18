import type { PublicProfileActivityFilter } from '../../domain/entities/public-profile.entity';
import type { ProfileExploreType } from '@/modules/activity/domain/profile-activity-kinds';

/** Query GET /users/:username/activity (mode terfilter = cursor keyset). */
export interface PublicActivityQueryInput {
  kind?: PublicProfileActivityFilter;
  exploreType?: ProfileExploreType;
  limit: number;
  cursor?: string;
}
