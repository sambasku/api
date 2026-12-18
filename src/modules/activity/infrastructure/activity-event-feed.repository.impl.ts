import { and, desc, eq, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { activityEvents, articleComments, bekesah, comments, articles, contributions, cuisineComments, cuisines, discussions, eventComments, events, jinye, jinyeComments, karyaComments, karyas, kreators, layanans, pantunReplies, pantuns, photoComments, placeComments, places, searchMisses, sponsorships, tuturAdatComments, tuturAdatEntries, usahaComments, users, usahas, votes, welcomeComments, wordAudios, wordImages, words } from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  actorNotMutedOnJinyeActivity,
  authorNotBlockedByViewer,
} from '@/shared/database/drizzle/user-block-filter';
import type { PublicActivityItem } from '@/modules/user/domain/entities/public-profile.entity';
import { feedExcludedUsageLabelClauses } from '@/shared/database/drizzle/usage-label-filters';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { ActivityItem, ActivityKind } from '../domain/entities/activity-item.entity';
import { eventGoingActivityBody } from '@/modules/event/domain/entities/event.entity';
import { snippetActivityBody } from '../application/utils/activity-body-snippet';
import type { ActivityEventKind } from '../domain/entities/activity-event.entity';
import {
  jinyeFeedPayload,
  stripJinyeFeedPrefix,
} from '../application/utils/activity-body-snippet';
import { resolveFeedPreview } from '../application/utils/feed-preview';
import {
  parseTujumanSharePayload,
  tujumanShareFeedText,
} from '@/modules/tujuman/domain/tujuman-share-payload';
import {
  FEED_CATEGORY_KINDS,
  PUBLIC_FEED_HIDDEN_EVENT_KINDS,
  PUBLIC_PROFILE_HIDDEN_EVENT_KINDS,
  type ActivityCursor,
} from '../domain/merge-activity';

const parentPantuns = alias(pantuns, 'parent_pantuns');
const jinyeForComment = alias(jinye, 'jinye_for_comment');
const welcomeJoinedUsers = alias(users, 'welcome_joined_users');

/**
 * Baca feed dari `activity_events` (write-through log) - pengganti agregasi
 * 11 query sumber. Event dibekukan saat kejadian; hanya visibility yang dicek
 * read-time.
 *
 * Visibility read-time per event:
 * - hidden_at is null (event tidak dicabut);
 * - bila target_word_id terisi: kata masih published, tidak soft-delete, tidak
 *   berlabel terlarang (join words);
 * - aktor: akun terhapus tetap tampil sebagai label "Akun tidak ditemukan"
 *   (karya tidak ikut hilang), avatar dikosongkan;
 * - excludeUserId: buang event milik viewer sendiri.
 */

const KIND_TO_WIRE: Record<ActivityEventKind, ActivityKind> = {
  word_created: 'word',
  word_verified: 'verification', // #99: verifikasi dibedakan dari vote di wire
  contribution_image: 'word_image',
  contribution_audio: 'word_audio',
  contribution_pron: 'pronunciation',
  contribution_example: 'example',
  place_photo_added: 'place_photo',
  usaha_photo_added: 'usaha_photo',
  cuisine_photo_added: 'culinary',
  event_photo_added: 'event',
  comment_created: 'comment',
vote_word: 'vote',
vote_comment: 'vote',
vote_meaning: 'vote',
  photo_loved: 'vote',
  discussion_created: 'discussion',
  chat_ping: 'chat',
  suggestion_applied: 'suggestion',
  suggestion_selfapply: 'suggestion',
  suggestion_created: 'suggestion',
  lemma_merge_created: 'suggestion',
  lemma_merge_applied: 'suggestion',
  contribution_submitted: 'contribution',
  search_miss: 'search_miss',
  user_joined: 'welcome',
  welcome_comment_created: 'welcome',
  card_shared: 'card_share',
  usaha_published: 'usaha',
  usaha_visited: 'usaha',
  usaha_comment_created: 'usaha',
  layanan_published: 'layanan',
  karya_published: 'karya',
  karya_comment_created: 'karya',
  kreator_claimed: 'karya',
  cuisine_published: 'culinary',
  cuisine_comment_created: 'culinary',
  place_published: 'place_listing',
  place_visited: 'place_listing',
  place_comment_created: 'place_listing',
  photo_comment_created: 'comment',
  event_published: 'event',
  event_going: 'event',
  event_comment_created: 'event',
  pantun_created: 'pantun',
  pantun_reply_created: 'pantun',
  article_published: 'article',
  article_comment_created: 'article',
  tutur_adat_published: 'tutur_adat',
  tutur_adat_comment_created: 'tutur_adat',
announcement: 'announcement',
  jinye_created: 'jinye',
  bekesah_created: 'bekesah',
  bekesah_reposted: 'bekesah',
  bekesah_comment_created: 'bekesah',
  bekesah_reacted: 'bekesah',
  jinye_comment_created: 'jinye',
  jinye_reposted: 'jinye',
  jinye_quote_created: 'jinye',
  jinye_reacted: 'vote',
  pantun_reacted: 'vote',
  comment_reacted: 'vote',
  chat_reacted: 'chat',
  community_proposal_created: 'community',
  community_published: 'community',
  leaderboard_rank_shared: 'leaderboard_rank',
  tujuman_shared: 'tujuman',
  user_avatar_updated: 'avatar_update',
  bejelujor_member_invited: 'bejelujor',
  bejelujor_tree_shared: 'bejelujor',
};

/** Label aksi per kind (badan feed; lemma diresolve terpisah). */
const KIND_BODY: Record<ActivityEventKind, string> = {
  word_created: '',
  word_verified: 'Memverifikasi kata',
  contribution_image: 'Menambah foto',
  contribution_audio: 'Merekam suara',
  contribution_pron: 'Menambah cara baca',
  contribution_example: 'Menambah contoh kalimat',
  place_photo_added: 'Menambah foto wisata',
  usaha_photo_added: 'Menambah foto usaha',
  cuisine_photo_added: 'Menambah foto kuliner',
  event_photo_added: 'Menambah foto acara',
  comment_created: '',
  vote_word: '',
  vote_comment: '',
  vote_meaning: '',
  photo_loved: 'Menyukai foto',
  discussion_created: '',
  chat_ping: 'Mengirim ping di chat publik',
  suggestion_applied: 'Mengusulkan perubahan',
  suggestion_selfapply: 'Melengkapi kata',
  suggestion_created: 'Mengusulkan perubahan',
  lemma_merge_created: 'Mengusulkan gabung kata',
  lemma_merge_applied: 'Menggabungkan kata',
  contribution_submitted: 'Mengusulkan kata baru',
  search_miss: '',
  user_joined: 'Bergabung di SambasKu',
  welcome_comment_created: 'Menyapa warga baru',
  card_shared: 'Membagikan kartu',
  usaha_published: 'Menambahkan usaha',
  usaha_visited: 'Pernah bertransaksi di usaha',
  usaha_comment_created: 'Mengomentari usaha',
  layanan_published: 'Menambahkan layanan publik',
  karya_published: 'Menambahkan karya',
  karya_comment_created: 'Mengomentari karya',
  kreator_claimed: 'Mengklaim profil kreator',
  cuisine_published: 'Menambahkan kuliner',
  cuisine_comment_created: 'Mengomentari kuliner',
  place_published: 'Menambahkan wisata',
  place_visited: 'Pernah singgah di wisata',
  place_comment_created: 'Mengomentari wisata',
  photo_comment_created: 'Mengomentari foto',
  event_published: 'Menambahkan acara',
  event_going: 'Berencana hadir di acara',
  event_comment_created: 'Mengomentari acara',
pantun_created: 'Menulis pantun',
pantun_reply_created: 'Membalas pantun',
article_published: 'Menulis artikel',
article_comment_created: 'Mengomentari artikel',
tutur_adat_published: 'Menulis Tutur Adat',
tutur_adat_comment_created: 'Mengomentari Tutur Adat',
announcement: 'Pengumuman',
  jinye_created: 'Jinye',
  bekesah_created: 'Menulis Bekesah',
  bekesah_reposted: 'Membagikan ulang Bekesah',
  bekesah_comment_created: 'Mengomentari Bekesah',
  bekesah_reacted: 'Bereaksi Bekesah',
  jinye_comment_created: 'Membalas Jinye',
  jinye_reposted: 'Membagikan ulang Jinye',
  jinye_quote_created: 'Mengutip Jinye',
  jinye_reacted: 'Bereaksi Jinye',
  pantun_reacted: 'Bereaksi pantun',
  comment_reacted: 'Bereaksi komentar',
  chat_reacted: 'Bereaksi di chat',
  community_proposal_created: 'Mengusulkan komunitas',
  community_published: 'Menambahkan komunitas',
  leaderboard_rank_shared: 'Membagikan posisi papan peringkat',
  tujuman_shared: 'Menyelesaikan Tujuman',
  user_avatar_updated: 'Mengubah foto profil',
  bejelujor_member_invited: 'Mengundang anggota silsilah',
  bejelujor_tree_shared: 'Membagikan silsilah publik',
};

/** Entity type votes untuk kind event vote (legacy hydration #94). */
function voteEntityTypeOfKind(kind: ActivityEventKind): 'word' | 'comment' | 'meaning' {
  if (kind === 'vote_word') return 'word';
  if (kind === 'vote_meaning') return 'meaning';
  return 'comment';
}

function quoted(s: string): string {
  return `"${s}"`;
}

/**
 * Cursor profil = id event (ULID). ULID monoton naik dengan waktu, jadi
 * id-desc == occurred_at-desc; keyset tuple (waktu, id) tetap benar dengan
 * waktu yang didekode dari 10 karakter pertama ULID (Crockford base32).
 */
const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function cursorFromEventId(id: string): { id: string; createdAt: Date } {
  let ms = 0;
  for (const c of id.slice(0, 10)) {
    const v = ULID_ALPHABET.indexOf(c);
    if (v < 0) return { id, createdAt: new Date(0) };
    ms = ms * 32 + v;
  }
  return { id, createdAt: new Date(ms) };
}

/** Kategori timeline profil publik (19-api-profil-publik). */
type ProfileCategory = 'contribution' | 'correction' | 'comment' | 'jinye';

/**
 * Kind event -> kategori profil. Empat set lama (kontrak 19-api-profil-publik)
 * tetap utuh; `correction` ditambahkan agar chip "Perbaikan" profil = set
 * "Perbaikan" feed beranda (#193), bukan `contribution` yang masih memuat
 * `word_created`/`contribution_submitted`. `jinye` = status Jinye (+ komen/
 * repost/quote) supaya "Aktivitas terbaru" memuat karya status.
 */
const PROFILE_KIND_SETS: Record<ProfileCategory, ActivityEventKind[]> = {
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
  correction: FEED_CATEGORY_KINDS.correction!,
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
  jinye: [
    'jinye_created',
    'jinye_reposted',
    'jinye_quote_created',
  ],
};

/** Mode merge profil: 1 query, gabungan kategori (#103). */
const MERGED_PROFILE_KINDS: ActivityEventKind[] = [
  ...PROFILE_KIND_SETS.contribution,
  ...PROFILE_KIND_SETS.comment,
  ...PROFILE_KIND_SETS.jinye,
  'bekesah_created',
  'bekesah_reposted',
  'word_verified',
  'suggestion_selfapply',
  'user_avatar_updated',
];

function profileCategoryOf(kind: ActivityEventKind): PublicActivityItem['kind'] {
  if (kind === 'user_avatar_updated') return 'avatar_update';
  if (kind === 'bekesah_created' || kind === 'bekesah_reposted') return 'bekesah';
  const hit = (Object.keys(PROFILE_KIND_SETS) as ProfileCategory[]).find(
    (cat) => (PROFILE_KIND_SETS[cat] as readonly string[]).includes(kind),
  );
  return hit ?? 'contribution';
}

function jinyeImageCount(images: unknown): number {
  return Array.isArray(images) ? images.length : 0;
}

/**
 * Copy Jinye: untuk `jinye_created` / `jinye_quote_created` utamakan kolom JOIN
 * live supaya edit body langsung konsisten di feed beranda & profil (#337);
 * fallback ke payload beku hanya bila kolom JOIN kosong. Kind lain
 * (`jinye_comment_created`, `jinye_reposted`) tetap pakai payload beku.
 * Hanya kind jinye_* - jangan ambil payload kind lain (mis. word_verified
 * "#56 Memverifikasi usulan X: {lemma}") atau placeholder lemma tak tersubstitusi.
 */
function jinyeCopyFromRow(
  kind: ActivityEventKind,
  row: Pick<
    FeedRow,
    | 'payload'
    | 'jinyeBody'
    | 'jinyeAskLemma'
    | 'jinyeQuoteBody'
    | 'jinyeAudioUrl'
    | 'jinyeImages'
  >,
): string | null {
  if (!kind.startsWith('jinye_')) return null;
  if (kind === 'jinye_created' || kind === 'jinye_quote_created') {
    const hasJoined =
      row.jinyeBody !== null ||
      row.jinyeQuoteBody !== null ||
      row.jinyeAudioUrl !== null ||
      jinyeImageCount(row.jinyeImages) > 0;
    if (hasJoined) {
      return jinyeFeedPayload({
        body: row.jinyeBody,
        quoteBody: kind === 'jinye_quote_created' ? row.jinyeQuoteBody : null,
        imageCount: jinyeImageCount(row.jinyeImages),
        hasAudio: !!row.jinyeAudioUrl?.trim(),
        askLemma: row.jinyeAskLemma,
      });
    }
  }
  const frozen = row.payload?.trim();
  if (frozen) return stripJinyeFeedPrefix(frozen);
  return null;
}

/**
 * Baris selectVisible + kolom JOIN (#103): semua kebutuhan buildItem/
 * listPublicByActor datang dari SATU query tanpa resolve per baris.
 */

const COMMENT_FEED_BODY_KINDS = new Set<ActivityEventKind>([
  'comment_created',
  'place_comment_created',
  'usaha_comment_created',
  'cuisine_comment_created',
  'event_comment_created',
  'karya_comment_created',
  'article_comment_created',
  'tutur_adat_comment_created',
  'jinye_comment_created',
  'welcome_comment_created',
]);

function liveCommentBodyFromRow(kind: ActivityEventKind, row: FeedRow): string | null {
  const raw =
    kind === 'comment_created'
      ? row.wordCommentBody
      : kind === 'place_comment_created'
        ? row.placeCommentBody
        : kind === 'usaha_comment_created'
          ? row.usahaCommentBody
          : kind === 'cuisine_comment_created'
            ? row.cuisineCommentBody
            : kind === 'event_comment_created'
              ? row.eventCommentBody
              : kind === 'karya_comment_created'
                ? row.karyaCommentBody
                : kind === 'article_comment_created'
                  ? row.articleCommentBody
                  : kind === 'tutur_adat_comment_created'
                    ? row.tuturAdatCommentBody
                    : kind === 'jinye_comment_created'
                      ? row.jinyeCommentBody
                      : kind === 'welcome_comment_created'
                        ? row.welcomeCommentBody
                        : null;
  const t = raw?.trim();
  return t ? snippetActivityBody(t, 120) : null;
}

interface FeedRow {
  id: string;
  kind: string;
  actorId: string | null;
  targetWordId: string | null;
  targetId: string | null;
  occurredAt: Date;
  payload: string | null;
  dedupeKey: string | null;
  wordStatus: string | null;
  /** Untuk wire #166: published + belum verified → status pending_review. */
  wordIsVerified: boolean | null;
  lemma: string | null;
  actorUserId: string | null;
  actorUsername: string | null;
  actorDisplayName: string | null;
  actorAvatarUrl: string | null;
  actorRole: string | null;
  actorDeletedAt: Date | null;
  actorDisplayedRoleBadge: string | null;
  /** Tier sponsorship aktif actor; null = bukan sponsor aktif. */
  actorSponsorTier: string | null;
  missTerm: string | null;
  /** #144: arah search-miss untuk di-wirer ke target.direction di feed. */
  missDirection: string | null;
  voteValue: number | null;
  /** #187: tempat untuk place_photo_added (LEFT JOIN places, published saja). */
  placeSlug: string | null;
  placeName: string | null;
  /** Usaha untuk usaha_published (LEFT JOIN usahas, published saja). */
  usahaSlug: string | null;
  layananSlug: string | null;
  layananName: string | null;
  karyaSlug: string | null;
  karyaTitle: string | null;
  kreatorSlug: string | null;
  kreatorDisplayName: string | null;
  /** Pantun pembuka untuk pantun_reply_created (LEFT JOIN, published saja). */
  replyParentId: string | null;
  /** Jinye induk untuk jinye_comment_created. */
  jinyeCommentParentId: string | null;
  /** Fallback copy Jinye bila payload beku kosong (event lama). */
  jinyeBody: string | null;
  jinyeAskLemma?: string | null;
  jinyeQuoteBody: string | null;
  jinyeAudioUrl: string | null;
  jinyeAudioDurationMs: number | null;
  jinyeImages: unknown;
  jinyeCommentImages: unknown;
  discussionImages: unknown;
  wordImageUrl: string | null;
  wordAudioUrl: string | null;
  wordAudioDurationMs: number | null;
  wordCommentImagePublicUrl: string | null;
  wordCommentImageUrl: string | null;
  placeCommentImagePublicUrl: string | null;
  placeCommentImageUrl: string | null;
  usahaCommentImagePublicUrl: string | null;
  usahaCommentImageUrl: string | null;
  cuisineCommentImagePublicUrl: string | null;
  cuisineCommentImageUrl: string | null;
  eventCommentImagePublicUrl: string | null;
  eventCommentImageUrl: string | null;
  karyaCommentImagePublicUrl: string | null;
  karyaCommentImageUrl: string | null;
  articleCommentImagePublicUrl: string | null;
  articleCommentImageUrl: string | null;
  /** Cuplikan komentar dari JOIN read-time (#326). */
  wordCommentBody: string | null;
  placeCommentBody: string | null;
  usahaCommentBody: string | null;
  cuisineCommentBody: string | null;
  eventCommentBody: string | null;
  karyaCommentBody: string | null;
  articleCommentBody: string | null;
  jinyeCommentBody: string | null;
  welcomeCommentBody: string | null;
  /** Username pemilik welcome untuk welcome_comment_created. */
  welcomeJoinedUsername: string | null;
  usahaName: string | null;
  /** Acara untuk event_published (LEFT JOIN events, published saja). */
  eventSlug: string | null;
  eventName: string | null;
  /** Jadwal acara untuk tense `event_going` (WIB, read-time). */
  eventStartsAt: Date | null;
  /**
   * Kuliner untuk cuisine_published (LEFT JOIN cuisines, published saja).
   * Tempat jual kuliner = usaha (bukan culinary_places; dihapus migrasi 0184).
   */
cuisineSlug: string | null;
cuisineName: string | null;
/** Artikel untuk article_published / article_comment_created (published saja). */
articleSlug: string | null;
articleTitle: string | null;
/** Tutur Adat untuk tutur_adat_published / tutur_adat_comment_created. */
tuturAdatSlug: string | null;
tuturAdatTitle: string | null;
tuturAdatCommentBody: string | null;
}

export class ActivityEventFeedRepositoryImpl {
  constructor(private readonly db: AppDatabase) {}

  /**
   * Halaman feed beranda. Keyset (occurred_at, id) desc.
   *
   * @param kinds #193: filter kategori chips. `undefined`/`null`/kosong =
   *   semua kind (`null` = kategori "Semua", jangan `[]`). Dijamin satu
   *   query yang sama (tidak ada N+1): visibility kata, aktor, dan term
   *   search-miss ikut lewat JOIN di `selectVisible`.
   */
  async listFeed(
    limit: number,
    before?: ActivityCursor,
    excludeUserId?: string,
    kinds?: ActivityEventKind[] | null,
    viewerId?: string | null,
    /** Auth + category=all: filter jam WIB daftar. Null = tanpa filter jam. */
    joinHourWib?: number | null,
  ): Promise<ActivityItem[]> {
    // #56: event superseded (usulan yang ceritanya sudah jadi verifikasi)
    // tidak tayang di feed home - profil (listByActor) tetap memuatnya.
    // Kind sensitif / moderasi: filter PUBLIC_FEED_HIDDEN_EVENT_KINDS.
    const rows = await this.selectVisible(
      limit,
      before,
      excludeUserId,
      undefined,
      kinds,
      true,
      true,
      undefined,
      false,
      viewerId,
      joinHourWib,
    );
    return this.buildItems(rows);
  }

  /** Halaman timeline profil publik (event actor tertentu). */
  async listByActor(
    actorId: string,
    limit: number,
    before?: ActivityCursor,
  ): Promise<ActivityItem[]> {
    const rows = await this.selectVisible(limit, before, undefined, actorId);
    return this.buildItems(rows);
  }

  /**
   * Timeline profil publik dalam bentuk PublicActivityItem (19-api-profil-publik).
   * Kategori profil dipetakan dari kind event:
   * - contribution: contribution_* + word_created + suggestion_applied (pengusul)
   * - comment: comment_created
   * - verification: word_verified + suggestion_selfapply
   * - vote: vote_*
   * Cursor = id event (ULID monoton turun) - kontrak lama pakai id sumber,
   * keduanya opaque bagi klien.
   *
   * Index seek: `activity_events_public_actor_feed_idx` (0279 / api#142 #3)
   * untuk visitor (`visibility = public`, `hidden_at` null).
   */
  async listPublicByActor(
    actorId: string,
    category: ProfileCategory | 'merged',
    limit: number,
    cursor?: string,
    includeOwnerOnly = false,
    viewerId?: string | null,
  ): Promise<{ items: PublicActivityItem[]; nextCursor: string | null; hasMore: boolean }> {
    // 'merged' = 1 query utk semua kategori (use-case profil dulu memanggil
    // method ini 4x paralel -> 4 subrequest tiap kali; #103).
    const kinds =
      category === 'merged'
        ? MERGED_PROFILE_KINDS
        : PROFILE_KIND_SETS[category];
    const rows = await this.selectVisible(
      limit + 1,
      cursor ? cursorFromEventId(cursor) : undefined,
      undefined,
      actorId,
      kinds,
      undefined,
      true,
      [...PUBLIC_PROFILE_HIDDEN_EVENT_KINDS],
      includeOwnerOnly,
      viewerId,
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items: PublicActivityItem[] = [];
    for (const row of page) {
      const kind = row.kind as ActivityEventKind;
      // #103: lemma & arah vote datang dari JOIN selectVisible - tanpa
      // resolveWord / query tabel votes per baris.
      const lemma = row.targetWordId ? row.lemma : null;
      // #94: payload beku menang (satu sumber kebenaran feed+profil). Live
      // votes hanya fallback untuk event lama tanpa payload.
      const voteValue = row.voteValue;
      const profileKind =
        category === 'merged' ? profileCategoryOf(kind) : category;
      const jinyeCopy = jinyeCopyFromRow(kind, row);
      const frozen = row.payload?.trim() || null;
      const tujumanShare =
        kind === 'tujuman_shared' ? parseTujumanSharePayload(frozen) : null;
      const goingBody =
        kind === 'event_going'
          ? eventGoingActivityBody(row.eventName, row.eventStartsAt)
          : null;
      const wordForTarget =
        row.targetWordId && row.lemma !== null
          ? { id: row.targetWordId, lemma: row.lemma }
          : null;
      const needsReviewWire =
        kind === 'contribution_submitted' &&
        !!wordForTarget &&
        (row.wordStatus === 'pending_review' ||
          (row.wordStatus === 'published' && row.wordIsVerified === false));
      let navTarget: ActivityItem['target'];
      if (needsReviewWire) {
        navTarget = { type: 'word', id: wordForTarget.id, status: 'pending_review' };
      } else if (row.wordStatus && row.wordStatus !== 'published') {
        navTarget = null;
      } else {
        navTarget = this.targetFor(kind, row, wordForTarget);
      }
      items.push({
        id: row.id,
        kind: profileKind,
        occurredAt: row.occurredAt,
        // id navigasi (kata, slug wisata, id Jinye, …) selaras target feed beranda.
        wordId: navTarget?.id ?? null,
        lemma,
        targetType: navTarget?.type ?? null,
        visibility: row.visibility === 'owner_only' ? 'owner_only' : 'public',
        previewImageUrl: tujumanShare?.imageUrl ?? null,
        // #512: mode mainan untuk fallback nav game (tanpa gambar).
        mode: tujumanShare
          ? tujumanShare.mode
          : kind === 'tujuman_shared'
            ? row.targetId === 'practice'
              ? 'practice'
              : 'daily'
            : null,
        summary: tujumanShare
          ? tujumanShareFeedText(tujumanShare)
          : goingBody
          ? goingBody
          : jinyeCopy
            ? jinyeCopy
            : frozen
              ? this.applyLemmaPlaceholder(frozen, lemma)
              : this.publicSummary(kind, lemma, row.targetId, voteValue),
      });
    }
    return {
      items,
      nextCursor: hasMore && page[page.length - 1] ? page[page.length - 1]!.id : null,
      hasMore,
    };
  }

  /**
   * #56: payload beku boleh menyimpan placeholder `{lemma}` (kata belum
   * tentu published saat verify). Satu substitusi untuk feed beranda dan
   * timeline profil. Tanpa lemma JOIN, placeholder dibuang.
   */
  private applyLemmaPlaceholder(text: string, lemma: string | null): string {
    if (lemma) return text.replaceAll('{lemma}', lemma);
    return text.replaceAll(' {lemma}', '').replace('{lemma}', '');
  }

  /** Wording timeline profil: aksi berimbuhan tanpa subjek (docs 23/19). */
  private publicSummary(
    kind: ActivityEventKind,
    lemma: string | null,
    targetId: string | null,
    voteValue: number | null = null,
  ): string {
    const q = lemma ? `"${lemma}"` : '';
    switch (kind) {
      case 'word_created':
        return `Menambahkan kata ${q}`.trim();
      case 'contribution_image':
        return `Menambahkan foto ${q}`.trim();
      case 'contribution_audio':
        return `Menambahkan rekaman suara ${q}`.trim();
      case 'contribution_pron':
        return `Menambahkan cara baca ${q}`.trim();
      case 'contribution_example':
        return `Menambahkan contoh kalimat ${q}`.trim();
      case 'suggestion_applied':
        return `Usulan perubahan diterima ${q}`.trim();
      case 'suggestion_selfapply':
        return `Melengkapi kata ${q}`.trim();
      case 'suggestion_created':
        return `Mengusulkan perubahan ${q}`.trim();
      case 'contribution_submitted':
        return `Mengusulkan kata baru ${q}`.trim();
    case 'place_photo_added':
      return 'Menambahkan foto wisata';
    case 'usaha_photo_added':
      return 'Menambahkan foto usaha';
    case 'cuisine_photo_added':
      return 'Menambahkan foto kuliner';
    case 'usaha_published':
      return 'Menambahkan usaha';
    case 'usaha_visited':
      return q
        ? `Pernah bertransaksi di ${q}`.trim()
        : 'Pernah bertransaksi di usaha';
    case 'layanan_published':
      return 'Menambahkan layanan publik';
    case 'community_published':
      return 'Menambahkan komunitas';
    case 'community_proposal_created':
      return 'Mengusulkan komunitas';
    case 'karya_published':
      return 'Menambahkan karya';
    case 'kreator_claimed':
      return 'Mengklaim profil kreator';
    case 'place_published':
      return 'Menambahkan wisata';
    case 'place_visited':
      return q ? `Pernah singgah di ${q}`.trim() : 'Pernah singgah di wisata';
    case 'place_comment_created':
      return 'Mengomentari wisata';
    case 'photo_comment_created':
      return 'Mengomentari foto';
    case 'usaha_comment_created':
      return 'Mengomentari usaha';
    case 'cuisine_comment_created':
      return 'Mengomentari kuliner';
    case 'user_avatar_updated':
      return 'Mengubah foto profil';
    case 'event_published':
      return 'Menambahkan acara';
    case 'event_going':
      return 'Berencana hadir di acara';
    case 'event_comment_created':
      return 'Mengomentari acara';
    case 'karya_comment_created':
      return 'Mengomentari karya';
    case 'pantun_created':
      return 'Menulis pantun';
    case 'pantun_reply_created':
      return 'Membalas pantun';
    case 'jinye_created':
      return 'Menulis Jinye';
    case 'bekesah_created':
      return 'Menulis Bekesah';
    case 'bekesah_reposted':
      return 'Membagikan ulang Bekesah';
    case 'bekesah_comment_created':
      return 'Mengomentari Bekesah';
    case 'bekesah_reacted':
      return 'Bereaksi Bekesah';
    case 'jinye_comment_created':
      return 'Membalas Jinye';
    case 'jinye_reposted':
      return 'Membagikan ulang Jinye';
    case 'jinye_quote_created':
      return 'Mengutip Jinye';
    case 'comment_created':
        return targetId ? `Mengomentari kata ${q}`.trim() : 'Mengomentari';
    case 'article_comment_created':
      return 'Mengomentari artikel';
      case 'word_verified':
        return `Memverifikasi kata ${q}`.trim();
      case 'vote_word':
      case 'vote_comment':
      case 'vote_meaning':
        // Kontrak feed lama: akhiran summary = arah vote (mobile parse ini).
        return voteValue === null || voteValue >= 0
          ? `${q} sudah pas`.trim()
          : `${q} perlu dicek ulang`.trim();
      default:
        return lemma ?? '';
    }
  }

  // ---------------------------------------------------------------- select --

  private feedSafeWordSql(): SQL | undefined {
    return sql`(
      ${words.deletedAt} is null
      and ${words.status} = 'published'
      and ${words.isVerified} = 1
      and ${sql.join(feedExcludedUsageLabelClauses(), sql` and `)}
    )`;
  }

  private baseConditions(excludeUserId?: string, actorId?: string): SQL[] {
    const conds: SQL[] = [sql`${activityEvents.hiddenAt} is null`];
    if (excludeUserId) {
      // #167: exclude self, kecuali announcement (admin pencipta tetap lihat
      // pengumumannya - itu broadcast, bukan karya pribadi).
      conds.push(
        sql`(${activityEvents.actorId} is null or ${activityEvents.actorId} <> ${excludeUserId} or ${activityEvents.kind} = 'announcement')`,
      );
    }
    if (actorId) {
      conds.push(sql`${activityEvents.actorId} = ${actorId}`);
    }
    return conds;
  }

  private async selectVisible(
    limit: number,
    before?: ActivityCursor,
    excludeUserId?: string,
    actorId?: string,
    kinds?: ActivityEventKind[] | null,
    excludeSuperseded?: boolean,
    excludePublicHiddenKinds?: boolean,
    hiddenKinds?: readonly ActivityEventKind[],
    includeOwnerOnly = false,
    viewerId?: string | null,
    joinHourWib?: number | null,
  ) {
    const occurredAt = activityEvents.occurredAt;
    const conds = this.baseConditions(excludeUserId, actorId);
    const blockFilter = authorNotBlockedByViewer(
      viewerId,
      activityEvents.actorId,
    );
    if (blockFilter) conds.push(blockFilter);
    const muteJinyeFilter = actorNotMutedOnJinyeActivity(
      viewerId,
      activityEvents.actorId,
      activityEvents.kind,
    );
    if (muteJinyeFilter) conds.push(muteJinyeFilter);
    if (!includeOwnerOnly) {
      conds.push(sql`${activityEvents.visibility} = 'public'`);
    }
    if (excludeSuperseded) {
      // #56: superseded = cerita lama yang sudah digantikan verifikasi.
      conds.push(sql`${activityEvents.supersededAt} is null`);
    }
    if (excludePublicHiddenKinds) {
      conds.push(
        notInArray(
          activityEvents.kind,
          [...(hiddenKinds ?? PUBLIC_FEED_HIDDEN_EVENT_KINDS)],
        ),
      );
    }
    if (kinds && kinds.length > 0) {
      conds.push(inArray(activityEvents.kind, kinds));
    }
    // Auth + Semua: bucket jam daftar WIB. Pengumuman selalu lolos.
    // Rekomendasi/trending tidak memanggil listFeed dengan joinHourWib.
    if (joinHourWib != null) {
      conds.push(
        or(
          eq(activityEvents.occurredHourWib, joinHourWib),
          eq(activityEvents.kind, 'announcement'),
        )!,
      );
    }

    if (before) {
      const beforeSeconds = Math.floor(before.createdAt.getTime() / 1000);
      const colon = before.id.indexOf(':');
      const entityId = colon >= 0 ? before.id.slice(colon + 1) : before.id;
      // Keyset tuple (occurred_at, id). Id event ULID monoton: detik sama ->
      // tiebreak id tetap benar (profil cursor = ULID polos, wire = kind:ulid).
      conds.push(
        sql`(${occurredAt}, ${activityEvents.id}) < (${beforeSeconds}, ${entityId})`,
      );
    }

    const rows = await this.db
      .select({
        id: activityEvents.id,
        kind: activityEvents.kind,
        actorId: activityEvents.actorId,
        targetWordId: activityEvents.targetWordId,
        targetId: activityEvents.targetId,
        occurredAt: activityEvents.occurredAt,
        visibility: activityEvents.visibility,
        // copy beku saat kejadian (#94): null = fallback bodyFor read-time
        payload: activityEvents.payload,
        dedupeKey: activityEvents.dedupeKey,
        // status kata untuk keputusan CTA (pending = tanpa target)
        wordStatus: words.status,
        wordIsVerified: words.isVerified,
        // #103: field dari JOIN - ganti resolveWord/resolveActor per baris.
        lemma: words.lemma,
        actorUserId: users.id,
        actorUsername: users.username,
        actorDisplayName: users.displayName,
        actorAvatarUrl: users.avatarUrl,
        actorRole: highestUserRoleSql,
        actorDeletedAt: users.deletedAt,
        actorDisplayedRoleBadge: users.displayedRoleBadge,
        actorSponsorTier: sponsorships.tier,
        // search_miss: term body feed; guard kind supaya kolisi id antar
        // tabel (ULID) tak pernah match utk kind lain.
        missTerm: searchMisses.term,
        // #144: arah search-miss (term Indonesia vs kata Sambas).
        missDirection: searchMisses.direction,
        // fallback arah vote utk event lama tanpa payload (#94) — diisi
        // batch terpisah sesudah rows terfetch (bukan JOIN per baris).
        voteValue: sql<number | null>`null`,
      placeSlug: places.slug,
      placeName: places.name,
      usahaSlug: usahas.slug,
      usahaName: usahas.name,
      layananSlug: layanans.slug,
      layananName: layanans.name,
      karyaSlug: karyas.slug,
      karyaTitle: karyas.title,
      kreatorSlug: kreators.slug,
      kreatorDisplayName: kreators.displayName,
      // pantun_reply_created: link ke pantun pembuka (balasan takedown →
      // baris feed ikut sembunyi; induk takedown → sembunyi juga).
      replyParentId: parentPantuns.id,
      jinyeCommentParentId: jinyeForComment.id,
      jinyeBody: jinye.body,
      jinyeAskLemma: jinye.askLemma,
      jinyeQuoteBody: jinye.quoteBody,
      jinyeAudioUrl: jinye.audioUrl,
      jinyeAudioDurationMs: jinye.audioDurationMs,
      jinyeImages: jinye.images,
      jinyeCommentImages: jinyeComments.images,
      discussionImages: discussions.images,
      wordImageUrl: wordImages.url,
      wordAudioUrl: wordAudios.url,
      wordAudioDurationMs: wordAudios.durationMs,
      wordCommentImagePublicUrl: comments.imagePublicUrl,
      wordCommentImageUrl: comments.imageUrl,
      placeCommentImagePublicUrl: placeComments.imagePublicUrl,
      placeCommentImageUrl: placeComments.imageUrl,
      usahaCommentImagePublicUrl: usahaComments.imagePublicUrl,
      usahaCommentImageUrl: usahaComments.imageUrl,
      cuisineCommentImagePublicUrl: cuisineComments.imagePublicUrl,
      cuisineCommentImageUrl: cuisineComments.imageUrl,
      eventCommentImagePublicUrl: eventComments.imagePublicUrl,
      eventCommentImageUrl: eventComments.imageUrl,
      karyaCommentImagePublicUrl: karyaComments.imagePublicUrl,
      karyaCommentImageUrl: karyaComments.imageUrl,
      articleCommentImagePublicUrl: sql<string | null>`null`,
      articleCommentImageUrl: articleComments.imageUrl,
      eventSlug: events.slug,
      eventName: events.name,
      eventStartsAt: events.startsAt,
      cuisineSlug: cuisines.slug,
      cuisineName: cuisines.name,
wordCommentBody: comments.body,
      placeCommentBody: placeComments.body,
      usahaCommentBody: usahaComments.body,
      cuisineCommentBody: cuisineComments.body,
      eventCommentBody: eventComments.body,
      karyaCommentBody: karyaComments.body,
      articleCommentBody: articleComments.body,
      jinyeCommentBody: jinyeComments.body,
      welcomeCommentBody: welcomeComments.body,
      welcomeJoinedUsername: welcomeJoinedUsers.username,
articleSlug: articles.slug,
articleTitle: articles.title,
tuturAdatSlug: tuturAdatEntries.slug,
tuturAdatTitle: tuturAdatEntries.title,
tuturAdatCommentBody: tuturAdatComments.body,
})
    .from(activityEvents)
      .leftJoin(
        words,
        and(
          eq(words.id, activityEvents.targetWordId),
          // hanya kata layak-tayang yang lolos; event tanpa kata ikut (left join).
          // Kata pending (usulan baru) tetap dijoin supaya lemma kebaca;
          // event-nya dikecualikan dari filter published lewat join ini.
          sql`(${this.feedSafeWordSql()} or ${activityEvents.kind} = 'contribution_submitted')`,
        ),
      )
      .leftJoin(users, eq(users.id, activityEvents.actorId))
      .leftJoin(
        sponsorships,
        and(
          eq(sponsorships.userId, users.id),
          isNull(sponsorships.deletedAt),
          sql`${sponsorships.since} <= date('now')`,
          or(
            isNull(sponsorships.endsOn),
            sql`${sponsorships.endsOn} >= date('now')`,
          ),
        ),
      )
      .leftJoin(
      comments,
      and(
        eq(activityEvents.kind, 'comment_created'),
        eq(comments.id, activityEvents.targetId),
        eq(comments.status, 'published'),
        isNull(comments.deletedAt),
      ),
    )
    .leftJoin(
      wordImages,
      and(
        eq(activityEvents.kind, 'contribution_image'),
        eq(wordImages.id, activityEvents.targetId),
        eq(wordImages.status, 'published'),
        isNull(wordImages.deletedAt),
      ),
    )
    .leftJoin(
      wordAudios,
      and(
        eq(activityEvents.kind, 'contribution_audio'),
        eq(wordAudios.id, activityEvents.targetId),
        eq(wordAudios.status, 'published'),
        isNull(wordAudios.deletedAt),
      ),
    )
      .leftJoin(
        placeComments,
        and(
          eq(activityEvents.kind, 'place_comment_created'),
          eq(placeComments.id, activityEvents.targetId),
          eq(placeComments.status, 'published'),
        ),
      )
      .leftJoin(
        places,
        and(
          // #187 foto wisata + wisata baru tayang + komentar wisata.
          sql`${activityEvents.kind} in ('place_photo_added', 'place_published', 'place_visited', 'place_comment_created')`,
          or(
            and(
              sql`${activityEvents.kind} in ('place_photo_added', 'place_published', 'place_visited')`,
              eq(places.id, activityEvents.targetId),
            ),
            and(
              eq(activityEvents.kind, 'place_comment_created'),
              eq(places.id, placeComments.placeId),
            ),
          ),
          eq(places.status, 'published'),
          sql`${places.deletedAt} is null`,
        ),
      )
    .leftJoin(
      photoComments,
      and(
        eq(activityEvents.kind, 'photo_comment_created'),
        eq(photoComments.id, activityEvents.targetId),
        eq(photoComments.status, 'published'),
      ),
    )
    .leftJoin(
      usahaComments,
      and(
        eq(activityEvents.kind, 'usaha_comment_created'),
        eq(usahaComments.id, activityEvents.targetId),
        eq(usahaComments.status, 'published'),
      ),
    )
    .leftJoin(
      usahas,
      and(
        sql`${activityEvents.kind} in ('usaha_published', 'usaha_photo_added', 'usaha_visited', 'usaha_comment_created')`,
        or(
          and(
            sql`${activityEvents.kind} in ('usaha_published', 'usaha_photo_added', 'usaha_visited')`,
            eq(usahas.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'usaha_comment_created'),
            eq(usahas.id, usahaComments.usahaId),
          ),
        ),
        eq(usahas.publishStatus, 'published'),
        sql`${usahas.deletedAt} is null`,
      ),
    )
    .leftJoin(
      layanans,
      and(
        eq(activityEvents.kind, 'layanan_published'),
        eq(layanans.id, activityEvents.targetId),
        eq(layanans.publishStatus, 'published'),
      ),
    )
    // Komentar karya: join dulu agar karya join bisa pakai karya_comments.karya_id.
    .leftJoin(
      karyaComments,
      and(
        eq(activityEvents.kind, 'karya_comment_created'),
        eq(karyaComments.id, activityEvents.targetId),
        eq(karyaComments.status, 'published'),
      ),
    )
    .leftJoin(
      karyas,
      and(
        sql`${activityEvents.kind} in ('karya_published', 'karya_comment_created')`,
        or(
          and(
            eq(activityEvents.kind, 'karya_published'),
            eq(karyas.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'karya_comment_created'),
            eq(karyas.id, karyaComments.karyaId),
          ),
        ),
        eq(karyas.publishStatus, 'published'),
        sql`${karyas.deletedAt} is null`,
      ),
    )
    .leftJoin(
      kreators,
      and(
        eq(activityEvents.kind, 'kreator_claimed'),
        eq(kreators.id, activityEvents.targetId),
        sql`${kreators.deletedAt} is null`,
      ),
    )
    .leftJoin(
      cuisineComments,
      and(
        eq(activityEvents.kind, 'cuisine_comment_created'),
        eq(cuisineComments.id, activityEvents.targetId),
        eq(cuisineComments.status, 'published'),
      ),
    )
    .leftJoin(
      cuisines,
      and(
        sql`${activityEvents.kind} in ('cuisine_published', 'cuisine_photo_added', 'cuisine_comment_created')`,
        or(
          and(
            sql`${activityEvents.kind} in ('cuisine_published', 'cuisine_photo_added')`,
            eq(cuisines.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'cuisine_comment_created'),
            eq(cuisines.id, cuisineComments.cuisineId),
          ),
        ),
        eq(cuisines.publishStatus, 'published'),
        sql`${cuisines.deletedAt} is null`,
      ),
    )

    // Komentar acara: join dulu agar event join bisa pakai event_comments.event_id.
    .leftJoin(
      eventComments,
      and(
        eq(activityEvents.kind, 'event_comment_created'),
        eq(eventComments.id, activityEvents.targetId),
        eq(eventComments.status, 'published'),
      ),
    )
    // Events: event_published pakai target_id; event_comment_created pakai
    // event_id dari join di atas (pola sama seperti article_comment_created).
    .leftJoin(
      events,
      and(
        sql`${activityEvents.kind} in ('event_published', 'event_going', 'event_comment_created')`,
        or(
          and(
            sql`${activityEvents.kind} in ('event_published', 'event_going')`,
            eq(events.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'event_comment_created'),
            eq(events.id, eventComments.eventId),
          ),
        ),
        eq(events.status, 'published'),
        sql`${events.deletedAt} is null`,
      ),
    )
    .leftJoin(
      discussions,
      and(
        eq(activityEvents.kind, 'discussion_created'),
        eq(discussions.id, activityEvents.targetId),
        eq(discussions.status, 'published'),
      ),
    )
    .leftJoin(
      pantuns,
      and(
        eq(activityEvents.kind, 'pantun_created'),
        eq(pantuns.id, activityEvents.targetId),
        eq(pantuns.status, 'published'),
      ),
    )
    .leftJoin(
      jinye,
      and(
        inArray(activityEvents.kind, [
          'jinye_created',
          'jinye_reposted',
          'jinye_quote_created',
        ]),
        eq(jinye.id, activityEvents.targetId),
        eq(jinye.status, 'published'),
      ),
    )
    .leftJoin(
      bekesah,
      and(
        inArray(activityEvents.kind, ['bekesah_created', 'bekesah_reposted']),
        eq(bekesah.id, activityEvents.targetId),
        eq(bekesah.status, 'published'),
      ),
    )
    .leftJoin(
      jinyeComments,
      and(
        eq(activityEvents.kind, 'jinye_comment_created'),
        eq(jinyeComments.id, activityEvents.targetId),
        eq(jinyeComments.status, 'published'),
      ),
    )
    .leftJoin(
      jinyeForComment,
      and(
        eq(activityEvents.kind, 'jinye_comment_created'),
        eq(jinyeForComment.id, jinyeComments.jinyeId),
        eq(jinyeForComment.status, 'published'),
      ),
    )
    .leftJoin(
      welcomeComments,
      and(
        eq(activityEvents.kind, 'welcome_comment_created'),
        eq(welcomeComments.id, activityEvents.targetId),
        eq(welcomeComments.status, 'published'),
      ),
    )
    .leftJoin(
      welcomeJoinedUsers,
      and(
        eq(activityEvents.kind, 'welcome_comment_created'),
        eq(welcomeJoinedUsers.id, welcomeComments.joinedUserId),
        isNull(welcomeJoinedUsers.deletedAt),
      ),
    )
    // pantun_reply_created: join balasan (published) + pantun induknya.
    // Balasan takedown/deleted → join kosong → baris feed sembunyi (visibility read-time).
    .leftJoin(
      pantunReplies,
      and(
        eq(activityEvents.kind, 'pantun_reply_created'),
        eq(pantunReplies.id, activityEvents.targetId),
        eq(pantunReplies.status, 'published'),
      ),
    )
    .leftJoin(
      parentPantuns,
      and(
        eq(activityEvents.kind, 'pantun_reply_created'),
        eq(parentPantuns.id, pantunReplies.parentId),
        eq(parentPantuns.status, 'published'),
      ),
    )
    .leftJoin(
      searchMisses,
      and(
        eq(activityEvents.kind, 'search_miss'),
        eq(searchMisses.id, activityEvents.targetId),
      ),
    )
    // Komentar artikel dulu (seperti pantun_replies → parent_pantuns):
    // articles butuh article_comments.article_id untuk kind comment.
    // Published-only: takedown/hapus penulis menyembunyikan event.
    .leftJoin(
      articleComments,
      and(
        eq(activityEvents.kind, 'article_comment_created'),
        eq(articleComments.id, activityEvents.targetId),
        eq(articleComments.status, 'published'),
      ),
    )
    // Artikel: article_published pakai target_id; comment pakai article_id
    // dari join di atas. Jangan coalesce(targetId, …) - target comment = id
    // komentar, bukan artikel.
    .leftJoin(
      articles,
      and(
        sql`${activityEvents.kind} in ('article_published', 'article_comment_created')`,
        or(
          and(
            eq(activityEvents.kind, 'article_published'),
            eq(articles.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'article_comment_created'),
            eq(articles.id, articleComments.articleId),
          ),
        ),
        eq(articles.status, 'published'),
        sql`${articles.deletedAt} is null`,
      ),
    )
    .leftJoin(
      tuturAdatComments,
      and(
        eq(activityEvents.kind, 'tutur_adat_comment_created'),
        eq(tuturAdatComments.id, activityEvents.targetId),
        eq(tuturAdatComments.status, 'published'),
      ),
    )
    .leftJoin(
      tuturAdatEntries,
      and(
        sql`${activityEvents.kind} in ('tutur_adat_published', 'tutur_adat_comment_created')`,
        or(
          and(
            eq(activityEvents.kind, 'tutur_adat_published'),
            eq(tuturAdatEntries.id, activityEvents.targetId),
          ),
          and(
            eq(activityEvents.kind, 'tutur_adat_comment_created'),
            eq(tuturAdatEntries.id, tuturAdatComments.entryId),
          ),
        ),
        eq(tuturAdatEntries.status, 'published'),
        sql`${tuturAdatEntries.deletedAt} is null`,
      ),
    )
      .where(
        and(
          ...conds,
          // event yang menyebut kata harus lolos visibility kata;
          // event tanpa kata (welcome, search_miss tanpa word) tetap masuk.
          sql`(${activityEvents.targetWordId} is null or ${words.id} is not null)`,
        // #187: foto wisata hanya tayang selama tempatnya published.
        sql`(${activityEvents.kind} <> 'place_photo_added' or ${places.id} is not null)`,
        // Wisata baru hanya tayang selama masih published (visibility read-time).
        sql`(${activityEvents.kind} <> 'place_published' or ${places.id} is not null)`,
        sql`(${activityEvents.kind} <> 'place_visited' or ${places.id} is not null)`,
        sql`(${activityEvents.kind} <> 'photo_comment_created' or ${photoComments.id} is not null)`,
        sql`(${activityEvents.kind} <> 'place_comment_created' or ${placeComments.id} is not null)`,
        sql`(${activityEvents.kind} <> 'place_comment_created' or ${places.id} is not null)`,
        // Acara baru / berencana datang hanya tayang selama masih published.
        sql`(${activityEvents.kind} <> 'event_published' or ${events.id} is not null)`,
        sql`(${activityEvents.kind} <> 'event_going' or ${events.id} is not null)`,
      // Diskusi hanya tayang selama masih published (edit re-queue / cabut = sembunyi).
      sql`(${activityEvents.kind} <> 'discussion_created' or ${discussions.id} is not null)`,
      // Pantun hanya tayang selama masih published (takedown = sembunyi).
      sql`(${activityEvents.kind} <> 'pantun_created' or ${pantuns.id} is not null)`,
      // Jinye hanya tayang selama published (arsip/hapus/takedown = sembunyi).
      sql`(${activityEvents.kind} not in ('jinye_created','jinye_reposted','jinye_quote_created') or ${jinye.id} is not null)`,
      sql`(${activityEvents.kind} not in ('bekesah_created','bekesah_reposted') or ${bekesah.id} is not null)`,
      sql`(${activityEvents.kind} <> 'jinye_comment_created' or ${jinyeComments.id} is not null)`,
      sql`(${activityEvents.kind} <> 'jinye_comment_created' or ${jinyeForComment.id} is not null)`,
      sql`(${activityEvents.kind} <> 'welcome_comment_created' or ${welcomeComments.id} is not null)`,
      sql`(${activityEvents.kind} <> 'welcome_comment_created' or ${welcomeJoinedUsers.id} is not null)`,
      // Balasan pantun: balasan & induknya harus published (visibility read-time).
      sql`(${activityEvents.kind} <> 'pantun_reply_created' or ${pantunReplies.id} is not null)`,
      sql`(${activityEvents.kind} <> 'pantun_reply_created' or ${parentPantuns.id} is not null)`,
        // Usaha hanya tayang selama masih published (visibility read-time).
        sql`(${activityEvents.kind} <> 'usaha_published' or ${usahas.id} is not null)`,
        sql`(${activityEvents.kind} <> 'usaha_visited' or ${usahas.id} is not null)`,
        sql`(${activityEvents.kind} <> 'usaha_comment_created' or ${usahaComments.id} is not null)`,
        sql`(${activityEvents.kind} <> 'usaha_comment_created' or ${usahas.id} is not null)`,
        sql`(${activityEvents.kind} <> 'layanan_published' or ${layanans.id} is not null)`,
        sql`(${activityEvents.kind} <> 'karya_published' or ${karyas.id} is not null)`,
        sql`(${activityEvents.kind} <> 'karya_comment_created' or ${karyaComments.id} is not null)`,
        sql`(${activityEvents.kind} <> 'karya_comment_created' or ${karyas.id} is not null)`,
        sql`(${activityEvents.kind} <> 'kreator_claimed' or ${kreators.id} is not null)`,
        sql`(${activityEvents.kind} <> 'usaha_photo_added' or ${usahas.id} is not null)`,
// Kuliner/tempat kuliner hanya tayang selama masih published.
sql`(${activityEvents.kind} <> 'cuisine_published' or ${cuisines.id} is not null)`,
sql`(${activityEvents.kind} <> 'cuisine_photo_added' or ${cuisines.id} is not null)`,
sql`(${activityEvents.kind} <> 'cuisine_comment_created' or ${cuisineComments.id} is not null)`,
sql`(${activityEvents.kind} <> 'cuisine_comment_created' or ${cuisines.id} is not null)`,
// Artikel hanya tayang selama published (arsip = sembunyi).
sql`(${activityEvents.kind} <> 'article_published' or ${articles.id} is not null)`,
// Komentar artikel: komentar & artikelnya harus published.
sql`(${activityEvents.kind} <> 'article_comment_created' or ${articleComments.id} is not null)`,
sql`(${activityEvents.kind} <> 'article_comment_created' or ${articles.id} is not null)`,
sql`(${activityEvents.kind} <> 'tutur_adat_published' or ${tuturAdatEntries.id} is not null)`,
sql`(${activityEvents.kind} <> 'tutur_adat_comment_created' or ${tuturAdatComments.id} is not null)`,
sql`(${activityEvents.kind} <> 'tutur_adat_comment_created' or ${tuturAdatEntries.id} is not null)`,
        sql`(${activityEvents.kind} <> 'comment_created' or ${comments.id} is not null)`,
        // #262: search_miss + usulan pending. Di-skip bila kind sudah di
        // PUBLIC_*_HIDDEN (feed/profil) - api#142 kurangi correlated EXISTS.
        ...(excludePublicHiddenKinds
          ? []
          : [
              sql`(${activityEvents.kind} <> 'search_miss' or not exists (
  select 1 from ${contributions} c
  where c.search_miss_id = ${activityEvents.targetId}
    and c.status = 'pending'
    and c.deleted_at is null
))`,
            ]),
      ),
    )
      .orderBy(desc(activityEvents.occurredAt), desc(activityEvents.id))
      .limit(limit);
    // Vote kinds hidden di feed/profil publik - skip hydrate no-op (api#142).
    if (!excludePublicHiddenKinds) {
      await this.hydrateLegacyVoteDirection(rows);
    }
    const needCommentHydrate =
      !kinds ||
      kinds.length === 0 ||
      kinds.some((k) => COMMENT_FEED_BODY_KINDS.has(k));
    if (needCommentHydrate) {
      await this.hydrateCommentBodies(rows);
    }
    return rows;
  }

  /**
   * Fallback arah vote untuk event lama tanpa payload (#94): satu query
   * batch `IN (...)` - bukan JOIN votes per baris (baca semua vote si
   * actor per event = ratusan rows untuk user aktif). Event pasca-#94
   * selalu punya payload beku → nol query tambahan.
   */
  private async hydrateLegacyVoteDirection(rows: FeedRow[]): Promise<void> {
    const pending = rows.filter(
      (r) =>
        (r.kind === 'vote_word' ||
          r.kind === 'vote_comment' ||
          r.kind === 'vote_meaning') &&
        !r.payload?.trim() &&
        r.actorId &&
        r.targetId,
    );
    if (pending.length === 0) return;
    const value = votes.value;
    const found = await this.db
      .select({
        userId: votes.userId,
        entityType: votes.entityType,
        entityId: votes.entityId,
        value,
      })
      .from(votes)
      .where(
        or(
          ...pending.map((r) =>
            and(
              eq(votes.userId, r.actorId!),
              eq(votes.entityType, voteEntityTypeOfKind(r.kind as ActivityEventKind)),
              eq(votes.entityId, r.targetId!),
            ),
          ),
        ),
      );
    const dir = new Map(
      found.map((v) => [`${v.userId}:${v.entityType}:${v.entityId}`, v.value]),
    );
    for (const r of pending) {
      r.voteValue =
        dir.get(
          `${r.actorId}:${voteEntityTypeOfKind(r.kind as ActivityEventKind)}:${r.targetId}`,
        ) ??
        null;
    }
  }


  /**
   * Cuplikan komentar untuk event lama tanpa payload saat JOIN tidak mengisi
   * body (mis. migrasi data). Satu query batch per tabel komentar.
   */
  private async hydrateCommentBodies(rows: FeedRow[]): Promise<void> {
    type Patch = {
      ids: string[];
      table:
        | 'word'
        | 'place'
        | 'usaha'
        | 'cuisine'
        | 'event'
        | 'karya'
        | 'article'
        | 'tutur_adat'
        | 'jinye';
    };
    const buckets: Record<Patch['table'], string[]> = {
      word: [],
      place: [],
      usaha: [],
      cuisine: [],
      event: [],
      karya: [],
      article: [],
      tutur_adat: [],
      jinye: [],
    };
    for (const r of rows) {
      if (r.payload?.trim()) continue;
      const kind = r.kind as ActivityEventKind;
      if (!COMMENT_FEED_BODY_KINDS.has(kind) || !r.targetId) continue;
      if (liveCommentBodyFromRow(kind, r)) continue;
      if (kind === 'comment_created') buckets.word.push(r.targetId);
      else if (kind === 'place_comment_created') buckets.place.push(r.targetId);
      else if (kind === 'usaha_comment_created') buckets.usaha.push(r.targetId);
      else if (kind === 'cuisine_comment_created') buckets.cuisine.push(r.targetId);
      else if (kind === 'event_comment_created') buckets.event.push(r.targetId);
      else if (kind === 'karya_comment_created') buckets.karya.push(r.targetId);
      else if (kind === 'article_comment_created') buckets.article.push(r.targetId);
      else if (kind === 'tutur_adat_comment_created') buckets.tutur_adat.push(r.targetId);
      else if (kind === 'jinye_comment_created') buckets.jinye.push(r.targetId);
    }
    const maps = new Map<string, string>();
    const load = async (
      ids: string[],
      table:
        | typeof comments
        | typeof placeComments
        | typeof usahaComments
        | typeof cuisineComments
        | typeof eventComments
        | typeof karyaComments
        | typeof articleComments
        | typeof tuturAdatComments
        | typeof jinyeComments,
      prefix: string,
    ) => {
      if (ids.length === 0) return;
      const found = await this.db
        .select({ id: table.id, body: table.body })
        .from(table)
        .where(inArray(table.id, [...new Set(ids)]));
      for (const row of found) {
        if (row.body?.trim()) maps.set(`${prefix}:${row.id}`, row.body.trim());
      }
    };
    await load(buckets.word, comments, 'word');
    await load(buckets.place, placeComments, 'place');
    await load(buckets.usaha, usahaComments, 'usaha');
    await load(buckets.cuisine, cuisineComments, 'cuisine');
    await load(buckets.event, eventComments, 'event');
    await load(buckets.karya, karyaComments, 'karya');
    await load(buckets.article, articleComments, 'article');
    await load(buckets.tutur_adat, tuturAdatComments, 'tutur_adat');
    await load(buckets.jinye, jinyeComments, 'jinye');
    for (const r of rows) {
      if (r.payload?.trim() || !r.targetId) continue;
      const kind = r.kind as ActivityEventKind;
      const prefix =
        kind === 'comment_created'
          ? 'word'
          : kind === 'place_comment_created'
            ? 'place'
            : kind === 'usaha_comment_created'
              ? 'usaha'
              : kind === 'cuisine_comment_created'
                ? 'cuisine'
                : kind === 'event_comment_created'
                  ? 'event'
                  : kind === 'karya_comment_created'
                    ? 'karya'
                    : kind === 'article_comment_created'
                      ? 'article'
                      : kind === 'tutur_adat_comment_created'
                        ? 'tutur_adat'
                        : kind === 'jinye_comment_created'
                          ? 'jinye'
                          : null;
      if (!prefix) continue;
      const body = maps.get(`${prefix}:${r.targetId}`);
      if (!body) continue;
      if (kind === 'comment_created') r.wordCommentBody = body;
      else if (kind === 'place_comment_created') r.placeCommentBody = body;
      else if (kind === 'usaha_comment_created') r.usahaCommentBody = body;
      else if (kind === 'cuisine_comment_created') r.cuisineCommentBody = body;
      else if (kind === 'event_comment_created') r.eventCommentBody = body;
      else if (kind === 'karya_comment_created') r.karyaCommentBody = body;
      else if (kind === 'article_comment_created') r.articleCommentBody = body;
      else if (kind === 'tutur_adat_comment_created') r.tuturAdatCommentBody = body;
      else if (kind === 'jinye_comment_created') r.jinyeCommentBody = body;
      else if (kind === 'welcome_comment_created') r.welcomeCommentBody = body;
    }
  }

  // ----------------------------------------------------------------- build --

  private buildItems(rows: FeedRow[]): ActivityItem[] {
    const out: ActivityItem[] = [];
    for (const row of rows) {
      const item = this.buildItem(row);
      if (item) out.push(item);
    }
    return out;
  }

  private buildItem(row: FeedRow): ActivityItem | null {
    const kind = row.kind as ActivityEventKind;
    // #103: semua field datang dari JOIN selectVisible - tanpa query per baris.
    const actor = this.actorFromRow(row);
    const word =
      row.targetWordId && row.lemma !== null
        ? { id: row.targetWordId, lemma: row.lemma }
        : null;
    let lemma = word?.lemma ?? null;

    // search_miss: lemma tidak ada; body pakai term aslinya (dari JOIN).
    if (kind === 'search_miss') {
      lemma = row.missTerm ?? null;
    }

    // Copy beku saat kejadian (#94) menang; fallback bodyFor untuk event
    // lama/backfill tanpa payload. #56: payload verifikasi menyimpan
    // placeholder {lemma} (kata belum tentu published saat verify) -
    // disubstitusi read-time dengan lemma JOIN.
    const frozen = row.payload?.trim() ? row.payload.trim() : null;
    // #124: payload announcement = JSON {title,...} - bukan copy human.
    // Body wire announcement diisi setelah parse di bawah.
    const isAnnouncement = kind === 'announcement';
    const jinyeCopy = jinyeCopyFromRow(kind, row);
    const goingBody =
      kind === 'event_going'
        ? eventGoingActivityBody(row.eventName, row.eventStartsAt)
        : null;
    const joinedComment =
      frozen === null && !jinyeCopy && !goingBody && COMMENT_FEED_BODY_KINDS.has(kind)
        ? liveCommentBodyFromRow(kind, row)
        : null;
    const tujumanShare =
      kind === 'tujuman_shared' ? parseTujumanSharePayload(frozen) : null;
    const body =
      tujumanShare
        ? tujumanShareFeedText(tujumanShare)
        : isAnnouncement
        ? ''
        : goingBody
          ? goingBody
          : jinyeCopy
            ? jinyeCopy
            : frozen !== null
              ? this.applyLemmaPlaceholder(frozen, lemma)
              : joinedComment ?? this.bodyFor(kind, lemma);
const subtitle =
kind === 'place_photo_added' || kind === 'place_published' || kind === 'place_visited'
? row.placeName
: kind === 'cuisine_published' || kind === 'cuisine_photo_added'
? row.cuisineName
: kind === 'usaha_published' || kind === 'usaha_photo_added' || kind === 'usaha_visited'
? row.usahaName
: kind === 'layanan_published'
? row.layananName
: kind === 'karya_published'
? row.karyaTitle
: kind === 'kreator_claimed'
? row.kreatorDisplayName
: kind === 'event_published'
? row.eventName
: kind === 'article_published' || kind === 'article_comment_created'
? row.articleTitle
: kind === 'tutur_adat_published' || kind === 'tutur_adat_comment_created'
? row.tuturAdatTitle
: this.subtitleFor(kind, lemma);
    // #99: arah vote dari copy beku (#94) - event kind DB tetap vote_word/
    // vote_comment, split cuma di wire supaya feed home variatif tanpa
    // migrasi kinds (kinds DB = kontrak AGENTS.md #25).
    let wire: ActivityKind = KIND_TO_WIRE[kind];
    if (wire === 'vote') {
      wire = /perlu dicek ulang/.test(body) ? 'vote_down' : 'vote_up';
    }
    // Kata non-published: tampil tanpa CTA (target null), kecuali #166.
    // #166 contribution_submitted: wire status 'pending_review' supaya
    // verifikator shortcut ke antrean - berlaku untuk DB pending_review
    // ATAU published + belum verified (usulan tamu/kontributor).
    let target: ActivityItem['target'];
    const needsReviewWire =
      kind === 'contribution_submitted' &&
      !!word &&
      (row.wordStatus === 'pending_review' ||
        (row.wordStatus === 'published' && row.wordIsVerified === false));
    if (needsReviewWire) {
      target = { type: 'word', id: word!.id, status: 'pending_review' };
    } else if (row.wordStatus && row.wordStatus !== 'published') {
      target = null;
    } else {
      target = this.targetFor(kind, row, word);
    }

    // #102 announcement: payload beku = JSON {title, body, actionUrl,
    // actionLabel, expiresAt}. Kadaluarsa = tetap tayang tapi expired=true
    // (mobile menandai & menonaktifkan action) supaya feed tak bergeser.
    let announcement: ActivityItem['announcement'] = null;
    // #124: body wire announcement = title human-readable (bukan JSON beku).
    let announcementTitle = 'Pengumuman';
    let announcementBody: string | null = null;
    if (kind === 'announcement') {
      let parsed: {
        title?: unknown;
        body?: unknown;
        bodyType?: unknown;
        actionUrl?: unknown;
        actionLabel?: unknown;
        expiresAt?: unknown;
      } | null = null;
      try {
        parsed = frozen ? JSON.parse(frozen) : null;
      } catch {
        parsed = null;
      }
      if (typeof parsed?.title === 'string' && parsed.title.trim()) {
        announcementTitle = parsed.title.trim();
      }
      if (typeof parsed?.body === 'string' && parsed.body.trim()) {
        announcementBody = parsed.body;
      }
      const bodyTypes = ['plain', 'html', 'md', 'webview'] as const;
      const bodyType = bodyTypes.includes(parsed?.bodyType as (typeof bodyTypes)[number])
        ? (parsed!.bodyType as (typeof bodyTypes)[number])
        : 'plain';
      announcement = {
        id: row.targetId ?? row.id,
        title: announcementTitle,
        body: announcementBody ?? announcementTitle,
        bodyType,
        actionUrl: typeof parsed?.actionUrl === 'string' ? parsed.actionUrl : null,
        actionLabel: typeof parsed?.actionLabel === 'string' ? parsed.actionLabel : null,
        expired:
          typeof parsed?.expiresAt === 'number' && parsed.expiresAt <= Date.now(),
      };
    }

    const preview = resolveFeedPreview({
      kind,
      dedupeKey: row.dedupeKey,
      wordImageUrl: row.wordImageUrl,
      wordAudioUrl: row.wordAudioUrl,
      wordAudioDurationMs: row.wordAudioDurationMs,
      jinyeAudioUrl: row.jinyeAudioUrl,
      jinyeAudioDurationMs: row.jinyeAudioDurationMs,
      discussionImages: row.discussionImages,
      jinyeImages: row.jinyeImages,
      jinyeCommentImages: row.jinyeCommentImages,
      wordCommentImagePublicUrl: row.wordCommentImagePublicUrl,
      wordCommentImageUrl: row.wordCommentImageUrl,
      placeCommentImagePublicUrl: row.placeCommentImagePublicUrl,
      placeCommentImageUrl: row.placeCommentImageUrl,
      usahaCommentImagePublicUrl: row.usahaCommentImagePublicUrl,
      usahaCommentImageUrl: row.usahaCommentImageUrl,
      cuisineCommentImagePublicUrl: row.cuisineCommentImagePublicUrl,
      cuisineCommentImageUrl: row.cuisineCommentImageUrl,
      eventCommentImagePublicUrl: row.eventCommentImagePublicUrl,
      eventCommentImageUrl: row.eventCommentImageUrl,
      karyaCommentImagePublicUrl: row.karyaCommentImagePublicUrl,
      karyaCommentImageUrl: row.karyaCommentImageUrl,
      articleCommentImagePublicUrl: row.articleCommentImagePublicUrl,
      articleCommentImageUrl: row.articleCommentImageUrl,
    });

    return {
      id: `${wire}:${row.id}`,
      kind: wire as ActivityKind,
      createdAt: row.occurredAt,
      actor,
      // #124: announcement pakai title human-readable; kind lain copy beku.
      body: isAnnouncement ? announcementTitle : body,
      subtitle,
      target,
      previewImageUrl: tujumanShare?.imageUrl ?? preview.previewImageUrl,
      previewImageCount: preview.previewImageCount,
      previewAudioUrl: preview.previewAudioUrl,
      previewAudioDurationMs: preview.previewAudioDurationMs,
      announcement,
    };
  }

  /**
   * Transform JOIN users -> bentuk wire. Replikasi 1:1 resolveActor lama
   * (per-baris query) - #103 N+1 dihilangkan, perilaku identik.
   */
  private actorFromRow(row: FeedRow) {
    if (!row.actorUserId) return null;
    const username = publicAccountName(row.actorUsername!, row.actorDeletedAt);
    const displayName = publicAccountDisplayName(
      row.actorDisplayName,
      row.actorUsername,
      row.actorDeletedAt,
    );
    // Akun terhapus: karya tetap tayang berlabel, tapi tidak bisa dibuka profilnya.
    const hidden = !!row.actorDeletedAt || row.actorUserId === ANONIM_USER_ID;
    const sponsorTier = hidden ? null : (row.actorSponsorTier ?? null);
    return {
      username: hidden ? null : username,
      displayName: username || displayName ? displayName ?? DELETED_LABEL : null,
      avatarUrl: row.actorDeletedAt ? null : (row.actorAvatarUrl ?? null),
      isVerifier: hidden ? false : isVerifierRole(row.actorRole ?? ''),
      isSponsor: sponsorTier != null,
      sponsorTier,
      displayedRoleBadge: hidden
        ? null
        : (row.actorDisplayedRoleBadge ?? null),
    };
  }

  private bodyFor(kind: ActivityEventKind, lemma: string | null): string {
    switch (kind) {
      case 'word_created':
        return lemma ? quoted(lemma) : '';
      case 'word_verified':
        return lemma ? `Memverifikasi kata · ${quoted(lemma)}` : 'Memverifikasi kata';
      case 'suggestion_applied':
        return lemma ? `Mengusulkan perubahan · ${quoted(lemma)}` : 'Mengusulkan perubahan';
      case 'suggestion_selfapply':
        return lemma ? `Melengkapi kata · ${quoted(lemma)}` : 'Melengkapi kata';
    case 'card_shared':
      return lemma ? `Membagikan kartu · ${quoted(lemma)}` : 'Membagikan kartu';
case 'usaha_published':
case 'usaha_visited':
case 'usaha_comment_created':
case 'layanan_published':
case 'community_published':
case 'community_proposal_created':
case 'karya_published':
case 'karya_comment_created':
case 'kreator_claimed':
case 'cuisine_published':
case 'cuisine_photo_added':
case 'cuisine_comment_created':
case 'place_published':
case 'place_visited':
case 'place_comment_created':
case 'photo_comment_created':
case 'event_published':
case 'event_going':
case 'event_comment_created':
case 'pantun_created':
case 'pantun_reply_created':
case 'article_published':
case 'tutur_adat_published':
case 'tutur_adat_comment_created':
case 'jinye_created':
case 'jinye_comment_created':
case 'jinye_reposted':
case 'jinye_quote_created':
case 'welcome_comment_created':
return KIND_BODY[kind];
      case 'search_miss':
        return lemma ? `Mencari "${lemma}" - belum ada di kamus.` : 'Mencari - belum ada di kamus.';
      case 'contribution_submitted':
        // #166: lemma di body supaya baris usulan dikenali (kontrak 37-doc).
        return lemma
          ? `${KIND_BODY[kind]} · ${quoted(lemma)}`
          : KIND_BODY[kind];
      case 'user_joined':
        return 'Bergabung di SambasKu';
      case 'contribution_image':
      case 'contribution_audio':
      case 'contribution_pron':
      case 'contribution_example':
        return lemma ? `${KIND_BODY[kind]} · ${quoted(lemma)}` : KIND_BODY[kind];
      default:
        return KIND_BODY[kind] ?? '';
    }
  }

  private subtitleFor(kind: ActivityEventKind, lemma: string | null): string | null {
    switch (kind) {
      case 'word_created':
        return 'Baru ditambahkan';
      // #132: subtitle 'Verifikasi' duplikat kindLabel mobile ('Verifikasi')
      // sehingga meta jadi "Verifikasi · Verifikasi". Selfapply pun salah
      // kategori (kindLabel 'Usulan' + subtitle 'Verifikasi'). Keduanya null.
      case 'word_verified':
      case 'suggestion_selfapply':
        return null;
      case 'suggestion_created':
        return 'Usulan baru';
      // #166: 'Usulan kata baru' duplikat dengan kindLabel mobile
      // (#132 pola sama untuk word_verified / suggestion_selfapply).
      case 'contribution_submitted':
        return null;
      case 'user_joined':
        return 'Selamat datang';
      default:
        return lemma;
    }
  }

  private targetFor(
    kind: ActivityEventKind,
    row: {
      id: string;
      targetId: string | null;
      targetWordId: string | null;
      missDirection: string | null;
      placeSlug?: string | null;
      usahaSlug?: string | null;
      layananSlug?: string | null;
      karyaSlug?: string | null;
      kreatorSlug?: string | null;
      eventSlug?: string | null;
      cuisineSlug?: string | null;
      replyParentId?: string | null;
      welcomeJoinedUsername?: string | null;
      jinyeCommentParentId?: string | null;
      articleSlug?: string | null;
      tuturAdatSlug?: string | null;
    },
    word: { id: string; lemma: string } | null,
  ): ActivityItem['target'] {
    switch (kind) {
      case 'word_created':
      case 'word_verified':
      case 'contribution_image':
      case 'contribution_audio':
      case 'contribution_pron':
      case 'contribution_example':
      case 'suggestion_applied':
      case 'suggestion_selfapply':
      case 'suggestion_created':
      case 'contribution_submitted':
      case 'card_shared':
      case 'vote_word':
        return word ? { type: 'word', id: word.id } : null;
      case 'comment_created':
        // #190: target wire = id KATA (navigasi detail kata), bukan id
        // komentar yang tersimpan di targetId. Kontrak docs 37 + feed lama
        // (activity.repository.impl listRecentComments pakai wordId).
        return row.targetWordId ? { type: 'word', id: row.targetWordId! } : null;
      case 'vote_comment':
        return row.targetWordId ? { type: 'word', id: row.targetWordId! } : null;
      case 'vote_meaning':
        return row.targetWordId ? { type: 'word', id: row.targetWordId! } : null;
      case 'discussion_created':
        return row.targetId ? { type: 'discussion', id: row.targetId! } : null;
      case 'chat_ping':
      case 'chat_reacted':
        return { type: 'chat', id: 'public' };
      case 'leaderboard_rank_shared':
        return row.targetId ? { type: 'leaderboard', id: row.targetId! } : null;
      case 'tujuman_shared': {
        // #512: id = ULID event (bukan mode). Mode dari kolom targetId
        // (`daily`|`practice`) untuk fallback buka game tanpa gambar.
        const mode =
          row.targetId === 'practice' ? ('practice' as const) : ('daily' as const);
        return { type: 'tujuman', id: row.id, mode };
      }
      case 'search_miss':
        return row.targetId
          ? {
              type: 'search_miss',
              id: row.targetId!,
              // #144: arah pencarian untuk prefill form usul di mobile.
              direction:
                row.missDirection === 'lemma' || row.missDirection === 'translation'
                  ? row.missDirection
                  : null,
            }
          : null;
      case 'place_photo_added':
        return row.placeSlug ? { type: 'place', id: row.placeSlug } : null;
      case 'usaha_published':
      case 'usaha_photo_added':
      case 'usaha_visited':
      case 'usaha_comment_created':
        return row.usahaSlug ? { type: 'usaha', id: row.usahaSlug } : null;
      case 'layanan_published':
        return row.layananSlug ? { type: 'layanan', id: row.layananSlug } : null;
      case 'community_published':
      case 'community_proposal_created':
        return null;
      case 'karya_published':
      case 'karya_comment_created':
        return row.karyaSlug ? { type: 'karya', id: row.karyaSlug } : null;
      case 'kreator_claimed':
        return row.kreatorSlug ? { type: 'kreator', id: row.kreatorSlug } : null;
case 'place_published':
case 'place_visited':
case 'place_comment_created':
      return row.placeSlug ? { type: 'place', id: row.placeSlug } : null;
      case 'event_published':
      case 'event_going':
      case 'event_comment_created':
        // Link ke acara yang di-publish / dikomentari / dihadiri (bukan id komentar).
        return row.eventSlug ? { type: 'event', id: row.eventSlug } : null;
    case 'pantun_created':
      return row.targetId ? { type: 'pantun', id: row.targetId! } : null;
    case 'jinye_created':
    case 'jinye_reposted':
    case 'jinye_quote_created':
      return row.targetId ? { type: 'jinye', id: row.targetId! } : null;
    case 'bekesah_created':
    case 'bekesah_reposted':
      return row.targetId ? { type: 'bekesah', id: row.targetId } : null;
    case 'jinye_comment_created':
      // Link ke Jinye induk (bukan id komen).
      return row.jinyeCommentParentId
        ? { type: 'jinye', id: row.jinyeCommentParentId }
        : null;
    case 'pantun_reply_created':
      // Link ke pantun pembuka yang dibalas (bukan id balasan).
      return row.replyParentId
        ? { type: 'pantun', id: row.replyParentId }
        : null;
      case 'cuisine_published':
      case 'cuisine_photo_added':
      case 'cuisine_comment_created':
        return row.cuisineSlug
          ? { type: 'culinary', id: row.cuisineSlug }
          : null;
      case 'user_joined':
      case 'user_avatar_updated':
        return row.targetId ? { type: 'user', id: row.targetId! } : null;
      case 'welcome_comment_created':
        return row.welcomeJoinedUsername
          ? { type: 'welcome', id: row.welcomeJoinedUsername }
          : null;
case 'announcement':
return row.targetId ? { type: 'announcement', id: row.targetId! } : null;
case 'article_published':
return row.articleSlug ? { type: 'article', id: row.articleSlug! } : null;
case 'article_comment_created':
// Link ke artikel yang dikomentari (bukan id komentar).
return row.articleSlug ? { type: 'article', id: row.articleSlug! } : null;
case 'tutur_adat_published':
case 'tutur_adat_comment_created':
return row.tuturAdatSlug
  ? { type: 'tutur_adat', id: row.tuturAdatSlug }
  : null;
default:
return null;
    }
  }
}

const DELETED_LABEL = 'Akun tidak ditemukan';
