import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

// Silsilah Bejelujor mode online (phase 3). Cermin kolom SQLite mobile +
// `rev` (counter per silsilah), `updated_by`, `deleted_at` (tombstone).
// Lihat docs/superpowers/specs/2026-11-30-bejelujor-design.md "Model data server".

export const BJ_PERSON_SEX = ['M', 'F', 'U'] as const;
export const BJ_TREE_ROLES = ['owner', 'editor', 'viewer'] as const;

export const bjTrees = sqliteTable('bj_trees', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  rev: integer('rev').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
});

export const BJ_INVITE_ROLES = ['editor', 'viewer'] as const;

export const bjTreeMembers = sqliteTable(
  'bj_tree_members',
  {
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    userId: text('user_id').notNull(),
    role: text('role', { enum: BJ_TREE_ROLES }).notNull(),
    joinedAt: text('joined_at').notNull(),
    /** Null untuk pemilik saat createFromSnapshot. */
    invitedBy: text('invited_by'),
    /** Soft-revoke: baris tetap ada, sync ditolak. */
    revokedAt: text('revoked_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.userId] }),
    index('idx_bj_tree_members_user').on(t.userId),
  ],
);

/** Link undangan reusable sampai revoked/expired (Phase 5). */
export const bjTreeInvites = sqliteTable(
  'bj_tree_invites',
  {
    token: text('token').primaryKey(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    role: text('role', { enum: BJ_INVITE_ROLES }).notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
    /**
     * Null = undangan link terbuka. Terisi = undangan terarah (hanya user ini
     * yang boleh accept). Migrasi 0252.
     */
    inviteeUserId: text('invitee_user_id'),
  },
  (t) => [
    index('idx_bj_tree_invites_tree').on(t.treeId),
    index('idx_bj_tree_invites_invitee').on(t.inviteeUserId),
  ],
);

export const bjPersons = sqliteTable(
  'bj_persons',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    name: text('name'),
    given: text('given'),
    surname: text('surname'),
    prefix: text('prefix'),
    suffix: text('suffix'),
    nickname: text('nickname'),
    sex: text('sex', { enum: BJ_PERSON_SEX }).notNull().default('U'),
    isLiving: integer('is_living'),
    notes: text('notes'),
    /**
     * Profil SambasKu yang dikaitkan ke node ini (anggota aktif pohon).
     * Hanya diisi lewat REST link/unlink (bukan sync op klien).
     */
    linkedUserId: text('linked_user_id'),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_persons_tree_rev').on(t.treeId, t.rev),
  ],
);

export const bjFamilies = sqliteTable(
  'bj_families',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    partner1Id: text('partner1_id'),
    partner2Id: text('partner2_id'),
    relationStatus: text('relation_status'),
    /** Cara kawin: resmi|adat|siri|kawin_lari|tidak_tercatat (Phase 6B). */
    marriageKind: text('marriage_kind'),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_families_tree_rev').on(t.treeId, t.rev),
  ],
);

// Kunci komposit (family_id, person_id) seperti tabel mobile. Tombstone
// juga dipakai di sini, jadi relasi yang dilepas tetap tercatat untuk pull.
export const bjFamilyChildren = sqliteTable(
  'bj_family_children',
  {
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    familyId: text('family_id').notNull(),
    personId: text('person_id').notNull(),
    pedigree: text('pedigree').notNull().default('birth'),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.familyId, t.personId] }),
    index('idx_bj_family_children_tree_rev').on(t.treeId, t.rev),
  ],
);

export const BJ_DATE_KINDS = [
  'exact',
  'about',
  'before',
  'after',
  'between',
  'range',
  'estimated',
  'calculated',
] as const;

export const bjEvents = sqliteTable(
  'bj_events',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    personId: text('person_id'),
    familyId: text('family_id'),
    type: text('type').notNull(),
    /** GEDCOM TYPE (EVEN) / deskripsi GRAD|OCCU. Opsional. */
    title: text('title'),
    dateText: text('date_text'),
    dateKind: text('date_kind', { enum: BJ_DATE_KINDS }),
    dateFrom: text('date_from'),
    dateTo: text('date_to'),
    place: text('place'),
    /** FK ke bj_places.id (Phase 3). Teks `place` tetap fallback. */
    placeId: text('place_id'),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_events_tree_rev').on(t.treeId, t.rev),
  ],
);

// Tempat terstruktur Nominatim (Phase 3). Sync ops entity `place` menyusul;
// kolom sudah ada supaya event.place_id bisa di-wire tanpa migrasi kedua.
export const bjPlaces = sqliteTable(
  'bj_places',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    displayName: text('display_name').notNull(),
    shortLabel: text('short_label').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    countryCode: text('country_code'),
    admin1: text('admin1'),
    admin2: text('admin2'),
    osmType: text('osm_type'),
    osmId: text('osm_id'),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_places_tree_rev').on(t.treeId, t.rev),
    index('idx_bj_places_osm').on(t.treeId, t.osmType, t.osmId),
  ],
);

// Petuturan panggilan kekerabatan Sambas (Paklong, Maklong, dst.). Multi-baris
// free text per orang, hanya tampil di detail (bukan kartu kanvas). Identik
// pola dengan `bj_events`: id ULID, pk komposit (tree_id, id), tombstone.
export const bjPersonAppellations = sqliteTable(
  'bj_person_appellations',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    personId: text('person_id').notNull(),
    value: text('value').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_person_appellations_tree_rev').on(t.treeId, t.rev),
  ],
);

// Gelar adat per orang (Phase 6C). Multi-baris free text + tanggal Phase 1.
// Pola sama appellation/events: id ULID, pk komposit (tree_id, id), tombstone.
export const bjPersonTitles = sqliteTable(
  'bj_person_titles',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    personId: text('person_id').notNull(),
    title: text('title').notNull(),
    grantedBy: text('granted_by'),
    note: text('note'),
    sortOrder: integer('sort_order').notNull().default(0),
    dateText: text('date_text'),
    dateKind: text('date_kind', { enum: BJ_DATE_KINDS }),
    dateFrom: text('date_from'),
    dateTo: text('date_to'),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_person_titles_tree_rev').on(t.treeId, t.rev),
  ],
);

/** Cara perolehan marga (Phase 6D). */
export const BJ_CLAN_ACQUIRED_KINDS = ['birth', 'marriage', 'adoption'] as const;

// Katalog marga flat per silsilah (Phase 6D). Tanpa parent_id.
export const bjClans = sqliteTable(
  'bj_clans',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    name: text('name').notNull(),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_clans_tree_rev').on(t.treeId, t.rev),
  ],
);

// Link orang ↔ marga (Phase 6D). ULID id (bukan PK komposit person+clan)
// supaya op sync seragam seperti appellation/person_title.
export const bjPersonClans = sqliteTable(
  'bj_person_clans',
  {
    id: text('id').notNull(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    personId: text('person_id').notNull(),
    clanId: text('clan_id').notNull(),
    acquiredKind: text('acquired_kind', { enum: BJ_CLAN_ACQUIRED_KINDS }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
    rev: integer('rev').notNull(),
    updatedBy: text('updated_by'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.treeId, t.id] }),
    index('idx_bj_person_clans_tree_rev').on(t.treeId, t.rev),
  ],
);

// Op yang sudah diterapkan server. Dipakai untuk idempotensi push: op_id
// yang diulang (respons hilang) dibalas applied, tidak ditulis ulang.
export const bjAppliedOps = sqliteTable(
  'bj_applied_ops',
  {
    opId: text('op_id').primaryKey(),
    treeId: text('tree_id').notNull().references(() => bjTrees.id),
    rev: integer('rev').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_bj_applied_ops_tree').on(t.treeId)],
);

/** Prefix Cloudinary `bejelujor/{treeId}/` menunggu Action purge. */
export const bjAssetPurgeQueue = sqliteTable(
  'bj_asset_purge_queue',
  {
    id: text('id').primaryKey(),
    treeId: text('tree_id').notNull(),
    publicIdPrefix: text('public_id_prefix').notNull(),
    createdAt: text('created_at').notNull(),
    purgedAt: text('purged_at'),
  },
  (t) => [index('idx_bj_asset_purge_pending').on(t.createdAt)],
);

/** Tautan publik read-only (Phase 5F). Soft-revoke via revoked_at. */
export const bjPublicShares = sqliteTable(
  'bj_public_shares',
  {
    slug: text('slug').primaryKey(),
    treeId: text('tree_id')
      .notNull()
      .references(() => bjTrees.id),
    includeLiving: integer('include_living').notNull().default(0),
    revAtPublish: integer('rev_at_publish').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (t) => [index('idx_bj_public_shares_tree').on(t.treeId)],
);

/** Audit trail push: satu baris per op applied (Phase 5A). */
export const bjHistory = sqliteTable(
  'bj_history',
  {
    id: text('id').primaryKey(),
    treeId: text('tree_id')
      .notNull()
      .references(() => bjTrees.id),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    rev: integer('rev').notNull(),
    op: text('op', { enum: ['create', 'update', 'delete'] }).notNull(),
    beforeJson: text('before_json'),
    afterJson: text('after_json'),
    actorUserId: text('actor_user_id').notNull(),
    at: text('at').notNull(),
  },
  (t) => [
    index('idx_bj_history_entity').on(t.treeId, t.entity, t.entityId, t.rev),
    index('idx_bj_history_actor').on(t.treeId, t.actorUserId, t.at),
  ],
);
