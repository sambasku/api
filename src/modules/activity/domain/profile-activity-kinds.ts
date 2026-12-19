import type { ActivityEventKind } from './entities/activity-event.entity';
import { FEED_CATEGORY_KINDS } from './merge-activity';

/** Chip profil publik (#562, pemisahan kamus vs interaksi sosial). */
export type ProfileChipCategory = 'kamus' | 'explore' | 'sosial';

/** @deprecated Query app lama - subset kind tetap dipakai di repo. */
export type LegacyProfileChipCategory =
  | 'contribution'
  | 'correction'
  | 'comment'
  | 'jinye';

export type ProfileFilterCategory =
  | ProfileChipCategory
  | LegacyProfileChipCategory
  | 'bekesah'
  | 'merged';

export type ProfileExploreType =
  | 'place'
  | 'usaha'
  | 'cuisine'
  | 'event'
  | 'karya'
  | 'article'
  | 'tutur_adat'
  | 'community'
  | 'pantun'
  | 'layanan'
  | 'bejelujor';

const SOSIAL_KINDS: ActivityEventKind[] = [
  'bekesah_created',
  'bekesah_reposted',
  'jinye_created',
  'jinye_reposted',
  'jinye_quote_created',
  'jinye_comment_created',
  'comment_created',
  'welcome_comment_created',
  'discussion_created',
];

const KAMUS_KINDS: ActivityEventKind[] = [
  'word_created',
  'contribution_image',
  'contribution_audio',
  'contribution_pron',
  'contribution_example',
  'suggestion_created',
  'contribution_submitted',
  ...(FEED_CATEGORY_KINDS.correction ?? []),
  'word_verified',
  'suggestion_selfapply',
  'tujuman_shared',
  'leaderboard_rank_shared',
];

const EXPLORE_ENTITY_COMMENTS: ActivityEventKind[] = [
  'article_comment_created',
  'tutur_adat_comment_created',
  'event_comment_created',
  'karya_comment_created',
  'place_comment_created',
  'usaha_comment_created',
  'cuisine_comment_created',
  'photo_comment_created',
];

const EXPLORE_KINDS: ActivityEventKind[] = [
  ...(FEED_CATEGORY_KINDS.explore ?? []),
  ...EXPLORE_ENTITY_COMMENTS,
  'kreator_claimed',
  'bejelujor_member_invited',
  'bejelujor_tree_shared',
];

/** Legacy (#193) - hanya untuk query deprecated. */
const LEGACY_PROFILE_KIND_SETS: Record<LegacyProfileChipCategory, ActivityEventKind[]> =
  {
    contribution: [
      'word_created',
      'contribution_image',
      'contribution_audio',
      'contribution_pron',
      'contribution_example',
      'suggestion_created',
      'contribution_submitted',
      'place_photo_added',
      'usaha_photo_added',
      'cuisine_photo_added',
      'usaha_published',
      'layanan_published',
      'karya_published',
      'kreator_claimed',
      'cuisine_published',
      'place_published',
      'event_published',
      'article_published',
      'tutur_adat_published',
      'community_published',
      'community_proposal_created',
      'leaderboard_rank_shared',
      'tujuman_shared',
    ],
    correction: [...(FEED_CATEGORY_KINDS.correction ?? [])],
    comment: [
      'comment_created',
      'article_comment_created',
      'tutur_adat_comment_created',
      'event_comment_created',
      'karya_comment_created',
      'place_comment_created',
      'photo_comment_created',
      'usaha_comment_created',
      'cuisine_comment_created',
      'jinye_comment_created',
      'welcome_comment_created',
    ],
    jinye: ['jinye_created', 'jinye_reposted', 'jinye_quote_created'],
  };

export const PROFILE_CHIP_KIND_SETS: Record<ProfileChipCategory, ActivityEventKind[]> =
  {
    kamus: KAMUS_KINDS,
    explore: EXPLORE_KINDS,
    sosial: SOSIAL_KINDS,
  };

export const PROFILE_EXPLORE_SUBTYPE_KINDS: Record<
  ProfileExploreType,
  ActivityEventKind[]
> = {
  place: [
    'place_published',
    'place_visited',
    'place_photo_added',
    'place_comment_created',
  ],
  usaha: [
    'usaha_published',
    'usaha_visited',
    'usaha_photo_added',
    'usaha_comment_created',
  ],
  cuisine: [
    'cuisine_published',
    'cuisine_photo_added',
    'cuisine_comment_created',
  ],
  event: ['event_published', 'event_going', 'event_comment_created'],
  karya: ['karya_published', 'karya_comment_created', 'kreator_claimed'],
  article: ['article_published', 'article_comment_created'],
  tutur_adat: ['tutur_adat_published', 'tutur_adat_comment_created'],
  community: ['community_published', 'community_proposal_created'],
  pantun: ['pantun_created', 'pantun_reply_created'],
  layanan: ['layanan_published'],
  bejelujor: ['bejelujor_member_invited', 'bejelujor_tree_shared'],
};

export const MERGED_PROFILE_KINDS: ActivityEventKind[] = [
  ...PROFILE_CHIP_KIND_SETS.kamus,
  ...PROFILE_CHIP_KIND_SETS.explore,
  ...PROFILE_CHIP_KIND_SETS.sosial,
  'user_avatar_updated',
];

const KAMUS_KIND_SET = new Set<string>(KAMUS_KINDS);
const EXPLORE_KIND_SET = new Set<string>(EXPLORE_KINDS);
const SOSIAL_KIND_SET = new Set<string>(SOSIAL_KINDS);

export function profileKindsForFilter(
  category: ProfileFilterCategory,
  exploreType?: ProfileExploreType,
): ActivityEventKind[] | null {
  if (category === 'merged') return null;
  if (category === 'bekesah') {
    return PROFILE_CHIP_KIND_SETS.sosial;
  }
  if (category === 'explore' && exploreType) {
    return PROFILE_EXPLORE_SUBTYPE_KINDS[exploreType];
  }
  if (category in PROFILE_CHIP_KIND_SETS) {
    return PROFILE_CHIP_KIND_SETS[category as ProfileChipCategory];
  }
  return LEGACY_PROFILE_KIND_SETS[category as LegacyProfileChipCategory];
}

export function profileCategoryOfEvent(
  kind: ActivityEventKind,
):
  | 'kamus'
  | 'explore'
  | 'sosial'
  | 'bekesah'
  | 'avatar_update' {
  if (kind === 'user_avatar_updated') return 'avatar_update';
  if (kind === 'bekesah_created' || kind === 'bekesah_reposted') {
    return 'bekesah';
  }
  if (SOSIAL_KIND_SET.has(kind)) return 'sosial';
  if (EXPLORE_KIND_SET.has(kind)) return 'explore';
  if (KAMUS_KIND_SET.has(kind)) return 'kamus';
  return 'kamus';
}

export function isLegacyProfileFilter(
  kind: string,
): kind is LegacyProfileChipCategory {
  return (
    kind === 'contribution' ||
    kind === 'correction' ||
    kind === 'comment' ||
    kind === 'jinye'
  );
}