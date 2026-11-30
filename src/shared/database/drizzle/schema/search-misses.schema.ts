import { sqliteTable, text, integer, unique, index } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { users } from './users.schema';

// Pencarian kosong (miss) - jadi peluang kontribusi di beranda
// (03-api + 14-api): user cari "kalintiak" tidak ketemu → tercatat di sini.
// Tayang di beranda hanya jika is_visible=true (default false; admin gate).
// Fulfilment + pending: denorm di kolom is_fulfilled / has_pending_contribution
// untuk read path (Dicari warga + hot-topics searched). Sumber sync tetap
// rule match derived (lemma / variant / translation published + pending contrib).
export const searchMisses = sqliteTable(
  'search_misses',
  {
    id: text('id').primaryKey().$defaultFn(() => generateId()),
    // kata yang dicari - normalized lower(trim), jadi unik per istilah
    // (boleh dikoreksi admin via PATCH - 14-api)
    term: text('term').notNull(),
    // lemma = Sambas→Indonesia (kata tidak ada); translation = Indonesia→Sambas
    direction: text('direction').notNull().default('lemma'),
    hitCount: integer('hit_count').notNull().default(1),
    lastSearchedAt: integer('last_searched_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
    // Gate beranda: false = panel admin saja. G3: insert baru boleh true
    // jika kill switch + quality/blocklist lolos (14-api).
    isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(false),
    // Denorm read path: true = ada kata published yang match term (lemma/variant/translation).
    isFulfilled: integer('is_fulfilled', { mode: 'boolean' }).notNull().default(false),
    // Denorm #262: true = ada ≥1 contribution pending bertaut search_miss_id.
    hasPendingContribution: integer('has_pending_contribution', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
    deletedBy: text('deleted_by').references(() => users.id),
  },
  (t) => [
    unique('search_misses_term_direction_unique').on(t.term, t.direction),
    index('search_misses_public_list_idx').on(
      t.isVisible,
      t.isFulfilled,
      t.hasPendingContribution,
      t.hitCount,
      t.id,
    ),
    index('search_misses_hot_searched_idx').on(
      t.isVisible,
      t.isFulfilled,
      t.hasPendingContribution,
      t.lastSearchedAt,
      t.hitCount,
    ),
  ],
);
