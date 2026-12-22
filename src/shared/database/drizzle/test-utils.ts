import { eq, getTableName, sql } from "drizzle-orm";
import {
  bjAppliedOps,
  bjEvents,
  bjFamilies,
  bjFamilyChildren,
  bjClans,
  bjPersonAppellations,
  bjPersonClans,
  bjPersonTitles,
  bjPersons,
  bjPlaces,
  bjTreeMembers,
  bjTrees,
} from "./schema/bejelujor.schema";
import type { AppDatabase } from "./client";
import { ensureTestDbReady } from "./test-client";
import {
  accountDeletionTokens,
  activityEvents,
  announcements,
  achievements,
  userAchievements,
  apiClients,
  appEngagementDaily,
  appSessions,
  appSettings,
  auditLogs,
  authIdentities,
  bookmarks,
  bugReports,
  categories,
  categorySuggestions,
  chatMessageDeletions,
  chatMessageRevisions,
  chatMessageModerationSnapshots,
  chatReactions,
  chatMessages,
  commentBlocklistWords,
  contentLinks,
  commentRevisions,
  comments,
  contributionReviews,
  contributions,
  deviceTokens,
  dialects,
  emailVerificationOtps,
  examples,
  languages,
  legalDocuments,
  lexicalRelations,
  wordGroupMembers,
  wordGroups,
  meaningTranslations,
  notificationCampaignRecipients,
  notificationCampaigns,
  notificationTemplates,
  notificationPushCooldowns,
  notifications,
  passwordResetTokens,
  placeContributions,
  placeAliases,
  placeImages,
  usahaContributions,
  usahaClaims,
  usahaReports,
  usahaImages,
  usahaItems,
  usahas,
  usahaCategories,
  layananCategories,
  layananContributions,
  layanans,
  culinaryCategories,
  cuisines,
  cuisineUsahas,
  culinaryContributions,
  eventContributions,
  eventPlaces,
  events,
  eventCategories,
  placeViews,
  places,
  placeCategories,
  regions,
  pronunciations,
  refreshTokens,
searchMisses,
searchMissSearchers,
discussionReplyRevisions,
discussionRevisions,
discussionReplies,
discussions,
  pantunReplyRevisions,
  pantunReplies,
  pantuns,
  pantunReports,
  pantunReactions,
  articleCommentRevisions,
  articleComments,
  articleBookmarks,
  articleClaps,
  articleReports,
  articleRevisions,
  articleContributions,
  articleTags,
  articles,
  encyclopediaTags,
  encyclopediaCategories,
  tuturAdatCommentRevisions,
  tuturAdatComments,
  tuturAdatClaps,
  tuturAdatEntryRevisions,
  tuturAdatReports,
  tuturAdatContributions,
  tuturAdatEntryTags,
  tuturAdatEntries,
  tuturAdatTags,
  tuturAdatCategories,
  webImportDetails,
  webImports,
  userConsents,
  userRoles,
  usernameChanges,
  userActivityDays,
  users,
  userSkips,
  ugcAbuseEvents,
  ugcAnonAbuseEvents,
  ugcAnonMutes,
  databaseBackupLogs,
  // WA admin (console #31) - log anak, sebelum template + usage
  waMessageLogs,
  waMessageTemplates,
  waUsage,
  verifierApplications,
  votes,
  wordAudios,
  wordCategories,
  wordClasses,
  wordEditSuggestions,
  wordImages,
  wordImportSessions,
  wordReports,
  wordCardShares,
  wordVariants,
  meaningVoteCounts,
  meanings,
  hotViewedSlots,
  feedTrending,
  hashtagQuotaEvents,
  hashtagUses,
  hashtagTrending,
  hashtags,
  wordSearchDaily,
  wordViewDayTotals,
  wordViews,
  languageWordCounts,
  usahaViews,
  karyaViews,
  karyaAccessClicks,
  layananViews,
  cuisineViews,
  articleViews,
  words,
  balehoEvents,
  balehoCommissions,
  balehoOccupancy,
  balehoPlacements,
  balehoFrames,
  balehoCreatives,
  leaderboardExcludedUsers,
  leaderboardWeekEntries,
  leaderboardWeeks,
  userWeekStats,
  // FK users / parent entity - wajib di truncateAll (CI SQLITE_CONSTRAINT)
  translations,
  jinyeAskAnswers,
  jinyeViews,
  jinyeCommentRevisions,
  jinyeComments,
  jinyeRevisions,
  jinyeLemmaLinks,
  contentReports,
  userBlocks,
  userFollows,
  jinyeAuthorMutes,
  voiceKickDenials,
  jinyeReports,
  jinyeReactions,
  commentReactions,
  jinye,
  bekesahComments,
  bekesahReactions,
  bekesah,
  // Cash / rekening (anak → induk; FK users / rekening / kategori)
  cashAttachments,
  cashTransactions,
  loans,
  rekonsiliasi,
  kewajiban,
  rekening,
  kategoriTransaksi,
  // Stickers + welcome comments (FK users)
  userStickerFavorites,
  stickers,
  welcomeCommentRevisions,
  welcomeComments,
  lemmaMergeRequests,
  ugcCommentLemmaLinks,
  discussionLemmaLinks,
  photoCommentRevisions,
  photoComments,
  photoLoves,
  tujumanGuesses,
  tujumanPlays,
  tujumanDailyAssignments,
  tujumanHistory,
  placeCommentRevisions,
  placeComments,
  placeVisits,
  usahaCommentRevisions,
  usahaComments,
  usahaVisits,
  cuisineCommentRevisions,
  cuisineComments,
  eventCommentRevisions,
  eventComments,
  eventGoings,
  eventImages,
  voiceRoomEvents,
  sponsorships,
  karyaCommentRevisions,
  karyaComments,
  karyaLemmaLinks,
  karyaExcerpts,
  karyaCredits,
  karyaContributions,
  karyas,
  kreatorClaims,
  kreators,
  voteResetArchives,
  dataProviders,
  dataStatistics,
  statisticViews,
} from "./schema";
import { FIRST_PARTY_SCOPE_STRING } from "@/modules/developer-oauth/domain/entities/api-client.entity";

/** Kategori acara awal (pola migrasi 0093). */
const ENCYCLOPEDIA_CATEGORY_SEED = [
  { id: "sejarah", name: "Sejarah", sortOrder: 10 },
  { id: "tokoh", name: "Tokoh", sortOrder: 20 },
  { id: "budaya-tradisi", name: "Budaya dan Tradisi", sortOrder: 30 },
  { id: "karya", name: "Karya dan Sastra", sortOrder: 40 },
  { id: "tempat", name: "Tempat dan Geografi", sortOrder: 50 },
  { id: "bahasa", name: "Bahasa", sortOrder: 60 },
  { id: "lainnya", name: "Lainnya", sortOrder: 99 },
] as const;

const EVENT_CATEGORY_SEED = [
  { id: "budaya-tradisi", name: "Budaya dan Tradisi" },
  { id: "festival-hiburan", name: "Festival dan Hiburan" },
  { id: "pariwisata", name: "Pariwisata" },
  { id: "olahraga", name: "Olahraga" },
  { id: "pendidikan", name: "Pendidikan" },
  { id: "keagamaan", name: "Keagamaan" },
  { id: "umkm", name: "UMKM dan Ekonomi Kreatif" },
  { id: "sosial", name: "Sosial dan Kemasyarakatan" },
  { id: "lainnya", name: "Lainnya" },
] as const;

const LEGAL_VERSION = "2026-09-26";
const FIRST_PARTY_SCOPES_JSON = JSON.stringify(
  FIRST_PARTY_SCOPE_STRING.split(" "),
);

/**
 * Seed referensi yang wajib ada setelah truncate (register consent + login
 * first-party). Isi selaras migrasi 0020/0021/0025.
 */
export async function reseedTestReferenceData(db: AppDatabase): Promise<void> {
  const now = new Date();
  await db
    .insert(appSettings)
    .values([
      {
        key: "oauth.third_party_registration",
        value: "closed",
        updatedAt: now,
        updatedBy: null,
      },
      {
        key: "oauth.request_log_retention_days",
        value: "90",
        updatedAt: now,
        updatedBy: null,
      },
      {
        key: "legal.terms_version",
        value: LEGAL_VERSION,
        updatedAt: now,
        updatedBy: null,
      },
      {
        key: "legal.privacy_version",
        value: LEGAL_VERSION,
        updatedAt: now,
        updatedBy: null,
      },
      // Migrasi 0025 - cooldown push hasil review (default 6 jam)
      {
        key: "notification.review_approve_push_cooldown_minutes",
        value: "360",
        updatedAt: now,
        updatedBy: null,
      },
      {
        key: "notification.review_reject_push_cooldown_minutes",
        value: "360",
        updatedAt: now,
        updatedBy: null,
      },
    // Migrasi 0029 - cooldown push diskusi komentar (default 3 menit)
    {
      key: "notification.word_comment_push_cooldown_minutes",
      value: "3",
      updatedAt: now,
      updatedBy: null,
    },
    // Migrasi 0103 - cooldown push media anak kata (#133, default 3 menit)
    {
      key: "notification.word_media_push_cooldown_minutes",
      value: "3",
      updatedAt: now,
      updatedBy: null,
    },
    ])
    .onConflictDoNothing();

  await db
    .insert(legalDocuments)
    .values([
      {
        id: "01LEGALPRIVACY20260926001",
        documentType: "privacy",
        version: LEGAL_VERSION,
        title: "Kebijakan Privasi",
        bodyMarkdown: "# Kebijakan Privasi (test seed)",
        status: "published",
        publishedAt: now,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: null,
      },
      {
        id: "01LEGALSTERMS202609260001",
        documentType: "terms",
        version: LEGAL_VERSION,
        title: "Syarat dan Ketentuan",
        bodyMarkdown: "# Syarat Ketentuan (test seed)",
        status: "published",
        publishedAt: now,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: null,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(apiClients)
    .values([
      {
        id: "01APICLIENTMOBILE000000001",
        clientId: "sambasku-mobile",
        clientSecretHash: null,
        name: "SambasKu Mobile",
        description: "Test seed",
        ownerUserId: null,
        status: "approved",
        isFirstParty: true,
        homepageUrl: null,
        privacyUrl: null,
        redirectUris: "[]",
        allowedScopes: FIRST_PARTY_SCOPES_JSON,
        allowedChannels: '["mobile"]',
        rateLimitTier: "first_party",
        createdAt: now,
        updatedAt: null,
      },
      {
        id: "01APICLIENTWEB00000000001",
        clientId: "sambasku-web",
        clientSecretHash: null,
        name: "SambasKu Web",
        description: "Test seed",
        ownerUserId: null,
        status: "approved",
        isFirstParty: true,
        homepageUrl: null,
        privacyUrl: null,
        redirectUris: "[]",
        allowedScopes: FIRST_PARTY_SCOPES_JSON,
        allowedChannels: '["web"]',
        rateLimitTier: "first_party",
        createdAt: now,
        updatedAt: null,
      },
      {
        id: "01APICLIENTCONSOLE00000001",
        clientId: "sambasku-console",
        clientSecretHash: null,
        name: "SambasKu Console",
        description: "Test seed",
        ownerUserId: null,
        status: "approved",
        isFirstParty: true,
        homepageUrl: null,
        privacyUrl: null,
        redirectUris: "[]",
        allowedScopes: FIRST_PARTY_SCOPES_JSON,
        allowedChannels: '["web"]',
        rateLimitTier: "first_party",
        createdAt: now,
        updatedAt: null,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(placeCategories)
    .values([
      {
        id: "wisata",
        name: "Wisata",
        sortOrder: 0,
        status: "published",
        createdAt: now,
      },
      {
        id: "kuliner",
        name: "Kuliner",
        sortOrder: 1,
        status: "published",
        createdAt: now,
      },
      {
        id: "budaya",
        name: "Budaya",
        sortOrder: 2,
        status: "published",
        createdAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(encyclopediaCategories)
    .values(
      ENCYCLOPEDIA_CATEGORY_SEED.map((c) => ({
        id: c.id,
        name: c.name,
        sortOrder: c.sortOrder,
        status: "published" as const,
        createdAt: now,
      })),
    )
    .onConflictDoNothing();

  // Seed sama dengan migrasi 0248_tutur_adat (truncateAll menghapus katalog).
  await db
    .insert(tuturAdatCategories)
    .values([
      { id: "serapah", name: "Serapah", sortOrder: 10, status: "published" as const, createdAt: now },
      { id: "pantan", name: "Pantan", sortOrder: 20, status: "published" as const, createdAt: now },
      { id: "punji", name: "Punji", sortOrder: 30, status: "published" as const, createdAt: now },
      { id: "syair", name: "Syair", sortOrder: 40, status: "published" as const, createdAt: now },
      { id: "lainnya", name: "Lainnya", sortOrder: 99, status: "published" as const, createdAt: now },
    ])
    .onConflictDoNothing();

  await db
    .insert(eventCategories)
    .values(
      EVENT_CATEGORY_SEED.map((c, i) => ({
        id: c.id,
        name: c.name,
        sortOrder: i,
        status: "published" as const,
        createdAt: now,
      })),
    )
    .onConflictDoNothing();

  // Seed sama dengan migrasi 0097_usaha (truncateAll menghapus katalog).
  await db
    .insert(usahaCategories)
    .values(
      [
        ["kuliner", "Kuliner"],
        ["jasa", "Jasa"],
        ["toko-kelontong", "Toko dan Kelontong"],
        ["pertanian", "Pertanian"],
        ["perikanan", "Perikanan"],
        ["kerajinan", "Kerajinan"],
        ["jasa-otomotif", "Jasa Otomotif"],
        ["laundry", "Laundry"],
        ["lainnya", "Lainnya"],
      ].map(([id, name], i) => ({
        id: id!,
        name: name!,
        sortOrder: i,
        status: "published" as const,
        createdAt: now,
      })),
    )
    .onConflictDoNothing();
  // Seed sama dengan migrasi 0212_layanan_categories (truncateAll menghapus master).
  await db
    .insert(layananCategories)
    .values([
      { id: "ambulance", name: "Ambulan", shortLabel: "Ambulan", icon: "ambulance", sortOrder: 0, createdAt: now },
      { id: "fire", name: "Pemadam kebakaran", shortLabel: "Damkar", icon: "flame", sortOrder: 1, createdAt: now },
      { id: "pmi", name: "Palang Merah Indonesia", shortLabel: "PMI", icon: "cross", status: "archived", sortOrder: 2, createdAt: now },
    ])
    .onConflictDoNothing();

  // Seed sama dengan migrasi 0098_culinary (truncateAll menghapus katalog).
  await db
    .insert(culinaryCategories)
    .values(
      [
        ["makanan-utama", "Makanan Utama"],
        ["camilan", "Camilan"],
        ["minuman", "Minuman"],
        ["jajanan-pasar", "Jajanan Pasar"],
        ["kue-tradisional", "Kue Tradisional"],
        ["lainnya", "Lainnya"],
      ].map(([id, name], i) => ({
        id: id!,
        name: name!,
        sortOrder: i,
        status: "published" as const,
        createdAt: now,
      })),
    )
    .onConflictDoNothing();
}

// Hapus semua tabel dalam urutan aman FK (anak dulu) - pakai ini di
// beforeEach/beforeAll integration & e2e test, jangan delete per tabel.
export async function truncateAll(db: AppDatabase): Promise<void> {
  await ensureTestDbReady();
  // Skip tabel yang belum ada di file DB test (migrasi lokal tertinggal).
  const existing = new Set(
    (
      await db.all<{ name: string }>(
        sql`select name from sqlite_master where type = 'table'`,
      )
    ).map((r) => r.name),
  );
  // FK siklus users.active_border_id -> user_achievements.id -> users.id:
  // kosongkan dulu kolom border aktif SEBELUM hapus tabel manapun.
  if (existing.has("users")) {
    await db.run(sql`update users set active_border_id = null`);
  }
  for (const table of [
    // Bejelujor online: anak dulu, lalu bj_trees (FK tree_id)
    bjAppliedOps,
    bjPersonAppellations,
    bjPersonClans,
    bjPersonTitles,
    bjClans,
    bjEvents,
    bjPlaces,
    bjFamilyChildren,
    bjFamilies,
    bjPersons,
    bjTreeMembers,
    bjTrees,
    auditLogs,
    wordReports,
    wordCardShares,
    bugReports,
    discussionReplyRevisions,
    discussionReplies,
    discussionRevisions,
    discussions,
    contributionReviews,
    contributions,
    wordEditSuggestions,
    votes,
    userSkips,
    commentBlocklistWords,
    commentRevisions,
    comments,
    bookmarks,
    notificationCampaignRecipients,
    notificationCampaigns,
    notificationTemplates,
    notificationPushCooldowns,
    notifications,
    deviceTokens,
    verifierApplications,
    waMessageLogs,
    waMessageTemplates,
    waUsage,
    lexicalRelations,
    // PRD relasi-lemma: anak word_groups (FK word_id) + grup (FK created_by) - sebelum words/users.
    wordGroupMembers,
    wordGroups,
    pronunciations,
    wordAudios,
    examples,
    meaningTranslations,
    // translations (translator_id / reviewed_by → users)
    translations,
    passwordResetTokens,
    accountDeletionTokens,
    refreshTokens,
    authIdentities,
    emailVerificationOtps,
    // Anak search_misses (FK) - wajib sebelum search_misses di bawah.
    searchMissSearchers,
    searchMisses,
    wordCategories,
    wordImages,
    wordVariants,
    // meaning_vote_counts FK meanings - wajib sebelum meanings.
    meaningVoteCounts,
    meanings,
    // hot_viewed_slots & word_views / day_totals FK words - sebelum words.
    hotViewedSlots,
    feedTrending,
    hashtagQuotaEvents,
    hashtagUses,
    hashtagTrending,
    hashtags,
    wordSearchDaily,
    wordViewDayTotals,
    wordViews,
    languageWordCounts,
    // Detail impor web FK words + web_imports - sebelum keduanya.
    webImportDetails,
    webImports,
    // FK words.id - sebelum words (CI SQLITE_CONSTRAINT pada delete words).
    tujumanGuesses,
    tujumanPlays,
    tujumanDailyAssignments,
    tujumanHistory,
    words,
    // Anak users (FK proposed_by/reviewed_by) - sebelum users.
    categorySuggestions,
    categories,
    wordClasses,
    dialects,
    languages,
    wordImportSessions,
    // Ledger abuse (FK user_id) + backup logs - sebelum users
    ugcAbuseEvents,
    ugcAnonAbuseEvents,
    ugcAnonMutes,
    databaseBackupLogs,
    // Pengumuman admin (#102) (FK created_by) - sebelum users
    announcements,
    // Achievement (FK user_id) - sebelum users
    userAchievements,
    // Katalog achievement - sebelum userAchievements (FK achievement_id)
    achievements,
    // Places CRUD (FK place_images.place_id) - anak dulu
    photoCommentRevisions,
    photoComments,
    photoLoves,
    tujumanGuesses,
    tujumanPlays,
    tujumanHistory,
    placeCommentRevisions,
    placeComments,
    placeVisits,
    placeContributions,
    placeAliases,
    placeImages,
    placeViews,
    places,
    placeCategories,
	// Usaha (anak dulu: contributions/claims/reports -> items -> usahas)
	usahaCommentRevisions,
	usahaComments,
	usahaVisits,
	usahaContributions,
	usahaClaims,
	usahaReports,
	usahaImages,
	usahaItems,
	usahaViews,
	// sponsorships & cuisine_usahas FK usahas - harus sebelum usahas
	sponsorships,
	cuisineUsahas,
	usahas,
	usahaCategories,
	layananContributions,
	layananViews,
	layanans,
	layananCategories,
// Kuliner (anak dulu: contributions -> relasi -> entitas -> kategori)
cuisineCommentRevisions,
cuisineComments,
culinaryContributions,
cuisineViews,
cuisines,
culinaryCategories,
      // Event/acara (FK event_places -> places/events) - anak dulu
      eventCommentRevisions,
      eventComments,
      eventGoings,
      eventImages,
      eventContributions,
      eventPlaces,
      events,
      eventCategories,
      statisticViews,
      dataStatistics,
      dataProviders,
      regions,
      // Ensiklopedia (artikel FK users) + impor web - sebelum users
      articleCommentRevisions,
      articleComments,
      articleBookmarks,
      articleClaps,
      articleReports,
      articleRevisions,
      articleContributions,
      articleTags,
      articleViews,
      articles,
      encyclopediaTags,
      encyclopediaCategories,
      // Tutur Adat (FK users) - anak dulu
      tuturAdatCommentRevisions,
      tuturAdatComments,
      tuturAdatClaps,
      tuturAdatEntryRevisions,
      tuturAdatReports,
      tuturAdatContributions,
      tuturAdatEntryTags,
      tuturAdatEntries,
      tuturAdatTags,
      tuturAdatCategories,
// Pantun (FK user_id/category_id) - anak dulu
pantunReports,
pantunReactions,
pantunReplyRevisions,
pantunReplies,
pantuns,
    // Jinye + lemma links (FK user_id / taken_down_by) - sebelum users
    jinyeAskAnswers,
    jinyeViews,
    jinyeCommentRevisions,
    jinyeComments,
    jinyeRevisions,
    jinyeLemmaLinks,
    contentReports,
    userBlocks,
    userFollows,
    jinyeAuthorMutes,
    voiceKickDenials,
    jinyeReports,
    jinyeReactions,
    // Comment react (#457) FK user_id - sebelum users
    commentReactions,
    jinye,
    bekesahComments,
    bekesahReactions,
    bekesah,
    discussionLemmaLinks,
    lemmaMergeRequests,
    ugcCommentLemmaLinks,
    // Karya / kreator (FK users) - anak dulu
    karyaCommentRevisions,
    karyaComments,
    karyaLemmaLinks,
    karyaExcerpts,
    karyaCredits,
    karyaContributions,
    karyaViews,
    karyaAccessClicks,
    karyas,
    kreatorClaims,
    kreators,
    voiceRoomEvents,
    voteResetArchives,
      // Event feed publik (FK actor_id) - sebelum users
      activityEvents,
      userActivityDays,
    // Baleho (anak dulu: events/commissions/occupancy → placements → frames → creatives)
    balehoEvents,
    balehoCommissions,
    balehoOccupancy,
    balehoPlacements,
    balehoFrames,
    balehoCreatives,
    // Leaderboard (entries sebelum weeks; entries FK users)
    leaderboardExcludedUsers,
    leaderboardWeekEntries,
    leaderboardWeeks,
    // Riwayat poin mingguan (FK users)
    userWeekStats,
    // Chat publik (FK user_id / editor_id / deleted_by) - sebelum users
    chatReactions,
    chatMessageModerationSnapshots,
    chatMessageRevisions,
    chatMessageDeletions,
    chatMessages,
    // Stickers + welcome (FK users)
    userStickerFavorites,
    stickers,
    welcomeCommentRevisions,
    welcomeComments,
    // Cash / rekening (anak → induk; FK users)
    cashAttachments,
    cashTransactions,
    loans,
    rekonsiliasi,
    kewajiban,
    rekening,
    kategoriTransaksi,
    // Content links (FK created_by) - sebelum users
    contentLinks,
    // Legal / OAuth - harus sebelum users (FK created_by / user_id / owner)
    userConsents,
    legalDocuments,
    appSettings,
    apiClients,
    appSessions,
    appEngagementDaily,
    userRoles,
    usernameChanges,
    users,
  ]) {
    if (!existing.has(getTableName(table))) continue;
    await db.delete(table);
  }

  await reseedTestReferenceData(db);
}

/** Set roles user di fixture test (multi role, junction user_roles). */
export async function setRoles(
  db: AppDatabase,
  userId: string,
  roles: string[],
): Promise<void> {
  await db.delete(userRoles).where(eq(userRoles.userId, userId));
  if (roles.length === 0) return;
  await db
    .insert(userRoles)
    .values(roles.map((role) => ({ userId, role })))
    .onConflictDoNothing();
}
