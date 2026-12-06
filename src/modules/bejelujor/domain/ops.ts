import { z } from 'zod';

// Kontrak wire silsilah online (snake_case, sama dengan API lain).
// Lihat docs/superpowers/specs/2026-11-30-bejelujor-design.md "Protokol sync".

export const BJ_MAX_PERSONS = 2000;
export const BJ_MAX_OPS_PER_PUSH = 200;
/**
 * Baris per tabel per halaman pull. Lebih besar dari 2.000 di spec: satu
 * snapshot bisa punya 4.000 baris di satu rev, dan halaman tidak boleh
 * memotong di tengah rev (lihat pull-page.ts).
 */
export const BJ_PULL_PAGE_ROWS = 5000;
/** Batas relasi per silsilah: keluarga ~ setengah orang, relasi anak ~ dua kali keluarga. */
const BJ_MAX_FAMILIES = BJ_MAX_PERSONS;
const BJ_MAX_CHILD_LINKS = BJ_MAX_PERSONS * 2;
const BJ_MAX_EVENTS = BJ_MAX_PERSONS * 2;
/** Petuturan panggilan: rata-rata tak banyak per orang, cap 10/orang. */
const BJ_MAX_APPELLATIONS = BJ_MAX_PERSONS * 10;
/** Gelar adat: cap 10/orang (sama appellation). */
const BJ_MAX_PERSON_TITLES = BJ_MAX_PERSONS * 10;
/** Katalog marga flat per silsilah (Phase 6D). */
const BJ_MAX_CLANS = 500;
/** Link orang↔marga: cap 5/orang. */
const BJ_MAX_PERSON_CLANS = BJ_MAX_PERSONS * 5;
/** Nilai panggilan (free text pendek: Paklong, Maklong, dst). */
export const BJ_APPELLATION_MAX_LEN = 60;
/** Cap per orang supaya UI tidak kebanjiran. */
export const BJ_APPELLATIONS_PER_PERSON = 20;

// Crockford base32, 26 karakter. Huruf besar atau kecil sama-sama sah:
// paket ulid di Dart menulis toString() huruf kecil. Simpan apa adanya, jangan diubah hurufnya.
export const BJ_ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const ulid = z.string().regex(BJ_ULID_RE, 'ID tidak valid.');
const isoTime = z.string().min(1).max(40);
const sexSchema = z.enum(['M', 'F', 'U']);
const livingSchema = z.union([z.literal(0), z.literal(1)]).nullable();

export const snapshotSchema = z.object({
  tree: z.object({
    id: ulid,
    title: z.string().trim().min(1, 'Judul silsilah wajib diisi.').max(120),
  }),
  persons: z
    .array(
      z.object({
        id: ulid,
        name: z.string().max(200).nullable(),
        // Opsional: klien pre-phase-1 tidak mengirim field nama terstruktur.
        given: z.string().max(100).nullable().optional(),
        surname: z.string().max(100).nullable().optional(),
        prefix: z.string().max(60).nullable().optional(),
        suffix: z.string().max(60).nullable().optional(),
        nickname: z.string().max(100).nullable().optional(),
        sex: sexSchema,
        is_living: livingSchema,
        notes: z.string().max(5000).nullable(),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_PERSONS, 'Silsilah maksimal 2.000 orang.'),
  families: z
    .array(
      z.object({
        id: ulid,
        partner1_id: ulid.nullable(),
        partner2_id: ulid.nullable(),
        relation_status: z.string().max(40).nullable(),
        // Opsional: klien pre-6B tidak mengirim.
        marriage_kind: z
          .enum(['resmi', 'adat', 'siri', 'kawin_lari', 'tidak_tercatat'])
          .nullable()
          .optional(),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_FAMILIES),
  family_children: z
    .array(
      z.object({
        family_id: ulid,
        person_id: ulid,
        pedigree: z.string().min(1).max(20),
        sort_order: z.number().int().min(0).max(100_000),
      }),
    )
    .max(BJ_MAX_CHILD_LINKS),
  events: z
    .array(
      z.object({
        id: ulid,
        person_id: ulid.nullable(),
        family_id: ulid.nullable(),
        type: z.string().min(1).max(40),
        // Opsional: klien lama tanpa life-event title.
        title: z.string().trim().max(80).nullable().optional(),
        date_text: z.string().max(100).nullable(),
        // Opsional: klien pre-phase-1 tidak mengirim tanggal terstruktur.
        date_kind: z
          .enum([
            'exact',
            'about',
            'before',
            'after',
            'between',
            'range',
            'estimated',
            'calculated',
          ])
          .nullable()
          .optional(),
        date_from: z.string().max(10).nullable().optional(),
        date_to: z.string().max(10).nullable().optional(),
        place: z.string().max(200).nullable(),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_EVENTS),
  // Opsional: snapshot dari klien pre-phase-0 tidak mengirim ini.
  person_appellations: z
    .array(
      z.object({
        id: ulid,
        person_id: ulid,
        value: z.string().trim().min(1).max(BJ_APPELLATION_MAX_LEN),
        sort_order: z.number().int().min(0).max(100_000),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_APPELLATIONS)
    .optional()
    .default([]),
  // Opsional: snapshot dari klien pre-6C tidak mengirim ini.
  person_titles: z
    .array(
      z.object({
        id: ulid,
        person_id: ulid,
        title: z.string().trim().min(1).max(120),
        granted_by: z.string().max(200).nullable().optional(),
        note: z.string().max(2000).nullable().optional(),
        sort_order: z.number().int().min(0).max(100_000),
        date_text: z.string().max(100).nullable().optional(),
        date_kind: z
          .enum([
            'exact',
            'about',
            'before',
            'after',
            'between',
            'range',
            'estimated',
            'calculated',
          ])
          .nullable()
          .optional(),
        date_from: z.string().max(10).nullable().optional(),
        date_to: z.string().max(10).nullable().optional(),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_PERSON_TITLES)
    .optional()
    .default([]),
  // Opsional: snapshot dari klien pre-6D tidak mengirim ini.
  clans: z
    .array(
      z.object({
        id: ulid,
        name: z.string().trim().min(1).max(120),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_CLANS)
    .optional()
    .default([]),
  person_clans: z
    .array(
      z.object({
        id: ulid,
        person_id: ulid,
        clan_id: ulid,
        acquired_kind: z.enum(['birth', 'marriage', 'adoption']),
        sort_order: z.number().int().min(0).max(100_000),
        updated_at: isoTime,
      }),
    )
    .max(BJ_MAX_PERSON_CLANS)
    .optional()
    .default([]),
});
export type SnapshotBody = z.infer<typeof snapshotSchema>;

/** Kolom yang boleh diubah lewat op, per entity. Kolom lain ditolak. */
export const OP_FIELDS = {
  tree: ['title'],
  person: [
    'name',
    'given',
    'surname',
    'prefix',
    'suffix',
    'nickname',
    'sex',
    'is_living',
    'notes',
  ],
  family: ['partner1_id', 'partner2_id', 'relation_status', 'marriage_kind'],
  family_child: ['pedigree', 'sort_order'],
  event: [
    'person_id',
    'family_id',
    'type',
    'title',
    'date_text',
    'date_kind',
    'date_from',
    'date_to',
    'place',
  ],
  appellation: ['person_id', 'value', 'sort_order'],
  person_title: [
    'person_id',
    'title',
    'granted_by',
    'note',
    'sort_order',
    'date_text',
    'date_kind',
    'date_from',
    'date_to',
  ],
  clan: ['name'],
  person_clan: ['person_id', 'clan_id', 'acquired_kind', 'sort_order'],
} as const;

export type OpEntity = keyof typeof OP_FIELDS;

const opFieldValue = z.union([z.string().max(5000), z.number(), z.null()]);

export const syncOpSchema = z
  .object({
    op_id: ulid,
    entity: z.enum([
      'tree',
      'person',
      'family',
      'family_child',
      'event',
      'appellation',
      'person_title',
      'clan',
      'person_clan',
    ]),
    action: z.enum(['upsert', 'delete']),
    id: ulid.optional(),
    family_id: ulid.optional(),
    person_id: ulid.optional(),
    base_rev: z.number().int().min(0),
    fields: z.record(z.string(), opFieldValue).optional(),
  })
  .superRefine((op, ctx) => {
    if (op.entity === 'family_child') {
      if (!op.family_id || !op.person_id) {
        ctx.addIssue({ code: 'custom', message: 'family_child butuh family_id dan person_id.' });
      }
    } else if (!op.id) {
      ctx.addIssue({ code: 'custom', message: `${op.entity} butuh id.` });
    }
    if (op.entity === 'tree' && op.action !== 'upsert') {
      ctx.addIssue({ code: 'custom', message: 'Silsilah hanya bisa diubah, tidak bisa dihapus lewat sync.' });
    }
    const allowed: readonly string[] = OP_FIELDS[op.entity];
    for (const key of Object.keys(op.fields ?? {})) {
      if (!allowed.includes(key)) {
        ctx.addIssue({ code: 'custom', message: `Kolom ${key} tidak bisa diubah lewat sync.` });
      }
    }
  });
export type SyncOp = z.infer<typeof syncOpSchema>;

export const opsBodySchema = z.object({
  ops: z.array(syncOpSchema).min(1).max(BJ_MAX_OPS_PER_PUSH),
});
export type OpsBody = z.infer<typeof opsBodySchema>;

/** Pesan Indonesia untuk kode aturan graph (kode sama dengan mobile). */
export const GRAPH_RULE_MESSAGES: Record<string, string> = {
  SELF_LINK: 'Orang tidak bisa jadi orang tua dirinya sendiri.',
  PARENT_CYCLE: 'Hubungan ini membuat orang jadi keturunannya sendiri.',
  PARENT_CHILD_MARRIAGE: 'Orang tua tidak bisa menikah dengan anaknya sendiri.',
  CHILD_OTHER_MARRIAGE: 'Anak ini sudah tercatat di perkawinan lain.',
};
