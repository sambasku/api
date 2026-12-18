/**
 * Kind resmi event aktivitas publik (write-through `activity_events`).
 *
 * Sumber kebenaran daftar event: AGENTS.md #25 + .cursor/rules/activity-events-public.mdc.
 * Tambah kind = update daftar itu + docs/api/37 + docs/mobile/23 di sesi yang sama.
 *
 * Mapping ke kind wire feed lama (`GET /api/v1/activity`): satu event kind bisa
 * tayang dengan kind wire lama supaya mobile tidak breaking (lihat `wireKind`).
 */
export const ACTIVITY_EVENT_KINDS = [
  'word_created',
  'word_verified',
  'contribution_image',
  'contribution_audio',
  'contribution_pron',
  'contribution_example',
  'place_photo_added',
  'usaha_photo_added',
  'cuisine_photo_added',
  'event_photo_added',
  'comment_created',
  'vote_word',
  'vote_comment',
  'vote_meaning',
  'discussion_created',
  'chat_ping',
  'chat_reacted',
  'suggestion_applied',
  'suggestion_selfapply',
  'suggestion_created',
  'lemma_merge_created',
  'lemma_merge_applied',
  'contribution_submitted',
  'search_miss',
  'user_joined',
  'welcome_comment_created',
  'card_shared',
 'usaha_published',
  'layanan_published',
  'karya_published',
  'kreator_claimed',
  'cuisine_published',
 'place_published',
  'event_published',
  'event_going',
  'place_visited',
  'usaha_visited',
  'pantun_created',
  'pantun_reply_created',
  'pantun_reacted',
  'comment_reacted',
  'article_published',
  'article_comment_created',
  'tutur_adat_published',
  'tutur_adat_comment_created',
  'event_comment_created',
  'karya_comment_created',
  'place_comment_created',
  'photo_comment_created',
  'photo_loved',
  'usaha_comment_created',
  'cuisine_comment_created',
  'announcement',
  'jinye_created',
  'bekesah_created',
  'bekesah_reposted',
  'bekesah_comment_created',
  'bekesah_reacted',
  'jinye_comment_created',
  'jinye_reposted',
  'jinye_quote_created',
  'jinye_reacted',
  'community_proposal_created',
  'community_published',
  'leaderboard_rank_shared',
  'tujuman_shared',
  'user_avatar_updated',
  'bejelujor_member_invited',
  'bejelujor_tree_shared',
] as const;

export type ActivityEventKind = (typeof ACTIVITY_EVENT_KINDS)[number];
export type ActivityEventVisibility = 'public' | 'owner_only';

/** Kind wire feed lama (kontrak `GET /api/v1/activity` tidak berubah). */
export function wireKind(kind: ActivityEventKind): string {
  switch (kind) {
    case 'word_created':
      return 'word';
    case 'word_verified':
    case 'suggestion_selfapply':
      return 'verification';
    case 'contribution_image':
      return 'word_image';
    case 'contribution_audio':
      return 'word_audio';
    case 'contribution_pron':
      return 'pronunciation';
    case 'contribution_example':
      return 'example';
    case 'place_photo_added':
      return 'place_photo';
    case 'usaha_photo_added':
      return 'usaha_photo';
    case 'cuisine_photo_added':
      return 'culinary';
    case 'comment_created':
      return 'comment';
    case 'vote_word':
      return 'vote';
    case 'vote_comment':
      return 'vote';
    case 'vote_meaning':
      return 'vote';
    case 'discussion_created':
      return 'discussion';
    case 'suggestion_applied':
      return 'suggestion';
    case 'suggestion_created':
    case 'lemma_merge_created':
    case 'lemma_merge_applied':
      return 'suggestion';
    case 'contribution_submitted':
      return 'contribution';
    case 'search_miss':
      return 'search_miss';
    case 'user_joined':
    case 'welcome_comment_created':
      return 'welcome';
    case 'card_shared':
      return 'card_share';
    case 'usaha_published':
    case 'usaha_visited':
    case 'usaha_comment_created':
      return 'usaha';
    case 'layanan_published':
      return 'layanan';
    case 'karya_published':
    case 'karya_comment_created':
    case 'kreator_claimed':
      return 'karya';
    case 'cuisine_published':
    case 'cuisine_comment_created':
      return 'culinary';
    case 'place_published':
    case 'place_visited':
    case 'photo_comment_created':
      return 'comment';
    case 'photo_loved':
      return 'vote';
    case 'place_comment_created':
      return 'place_listing';
case 'event_published':
case 'event_going':
case 'event_comment_created':
case 'event_photo_added':
return 'event';
  case 'pantun_created':
  case 'pantun_reply_created':
  case 'pantun_reacted':
    return 'pantun';
  case 'comment_reacted':
    return 'vote';
case 'article_published':
case 'article_comment_created':
      return 'article';
case 'tutur_adat_published':
case 'tutur_adat_comment_created':
      return 'tutur_adat';
case 'announcement':
      return 'announcement';
    case 'jinye_created':
    case 'jinye_comment_created':
    case 'jinye_reposted':
    case 'jinye_quote_created':
    case 'jinye_reacted':
      return 'jinye';
    case 'bekesah_created':
    case 'bekesah_reposted':
    case 'bekesah_comment_created':
    case 'bekesah_reacted':
      return 'bekesah';
    case 'community_proposal_created':
    case 'community_published':
      return 'community';
    case 'chat_ping':
    case 'chat_reacted':
      return 'chat';
    case 'leaderboard_rank_shared':
      return 'leaderboard_rank';
    case 'tujuman_shared':
      return 'tujuman';
    case 'user_avatar_updated':
      return 'avatar_update';
    case 'bejelujor_member_invited':
    case 'bejelujor_tree_shared':
      return 'bejelujor';
  }
}

/** Baris `activity_events` mentah. */
export interface ActivityEventRow {
  id: string;
  kind: ActivityEventKind;
  actorId: string | null;
  targetWordId: string | null;
  targetId: string | null;
  occurredAt: Date;
  hiddenAt: Date | null;
  dedupeKey: string | null;
}

/** Input append; `occurredAt` default now, diisi eksplisit saat backfill. */
export interface AppendActivityEventInput {
  kind: ActivityEventKind;
  actorId?: string | null;
  targetWordId?: string | null;
  targetId?: string | null;
  occurredAt?: Date;
  /** Idempotensi caller; insert bentrok = event lama dipakai (upsert hidden). */
  dedupeKey?: string | null;
  /** Copy feed beku pada momen kejadian (mis. `"apam" sudah pas`); optional. */
  payload?: string | null;
  /** true = event dengan dedupeKey sama disembunyikan (mis. miss ditarik). */
  hidden?: boolean;
  /**
   * #56: nama tampilan pengusul utk kind word_verified (copy beku
   * "Memverifikasi usulan {name}: ..."). Ambil dari row yang sudah di-load
   * caller - tanpa query ekstra.
   */
  proposedByName?: string | null;
  /** mobile#402: visibilitas per-item (default 'public'). */
  visibility?: ActivityEventVisibility;
}
