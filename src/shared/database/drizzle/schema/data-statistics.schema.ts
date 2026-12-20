import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Kategori kurasi katalog statistik (nullable di master).
 */
export const statisticCategories = sqliteTable(
  'statistic_categories',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    label: text('label').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [uniqueIndex('statistic_categories_slug_uidx').on(t.slug)],
);

/**
 * Produsen data statistik (Open Data Sambas, dan sumber lain nanti).
 * URL disimpan bersih, tanpa UTM.
 */
export const dataProviders = sqliteTable('data_providers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  logoUrl: text('logo_url'),
  description: text('description'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }),
});

/**
 * Master statistik. Aturan gambar (join, alias, encoding) ada di `ast_json`,
 * bukan tabel terpisah. Kontrak dokumen: docs/STATISTIC_AST_BOOK.md.
 */
export const dataStatistics = sqliteTable(
  'data_statistics',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    providerId: text('provider_id')
      .notNull()
      .references(() => dataProviders.id),
    categoryId: text('category_id').references(() => statisticCategories.id),
    /** 0 mati, 1 hidup. Saklar operator, bukan hasil probe. */
    enabled: integer('enabled').notNull().default(0),
    geoScope: text('geo_scope', {
      enum: ['kabupaten', 'kecamatan', 'desa'],
    })
      .notNull()
      .default('kecamatan'),
    outputKind: text('output_kind', {
      enum: ['chart', 'table', 'image', 'url', 'text', 'markdown'],
    })
      .notNull()
      .default('chart'),
    chartType: text('chart_type', {
      enum: ['line', 'bar_vertical', 'bar_horizontal', 'pie'],
    }).notNull(),
    mapVersion: integer('map_version').notNull().default(1),
    sourceAdapter: text('source_adapter').notNull(),
    sourceUrl: text('source_url').notNull(),
    /** Halaman human-readable (bukan URL JSON fetch). Dipakai sebagai origin_url di API publik. */
    sourcePageUrl: text('source_page_url').notNull().default(''),
    rowsPath: text('rows_path').notNull().default('data'),
    metadataTitle: text('metadata_title').notNull(),
    titleTemplate: text('title_template').notNull(),
    astJson: text('ast_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('data_statistics_slug_uidx').on(t.slug),
    index('data_statistics_provider_idx').on(t.providerId),
    index('data_statistics_enabled_idx').on(t.enabled),
    index('data_statistics_geo_scope_enabled_idx').on(t.geoScope, t.enabled),
    index('data_statistics_category_enabled_idx').on(t.categoryId, t.enabled),
  ],
);
