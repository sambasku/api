import { and, desc, eq, inArray, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  dataProviders,
  dataStatistics,
  statisticCategories,
} from '@/shared/database/drizzle/schema/data-statistics.schema';
import { ConflictError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import type { StatisticChartType } from '../domain/ast';
import type { StatisticGeoEntity } from '../domain/ast-v2';
import type {
  DataProvider,
  DataStatistic,
  DataStatisticWithProvider,
  StatisticCategory,
  StatisticCategoryFacet,
  StatisticCategoryRef,
} from '../domain/entities/statistic.entity';
import type {
  CreateDataProviderInput,
  CreateDataStatisticInput,
  CreateStatisticCategoryInput,
  ListEnabledStatisticsPageInput,
  ListEnabledStatisticsPageResult,
  StatisticRepository,
  UpdateDataProviderInput,
  UpdateDataStatisticInput,
  UpdateStatisticCategoryInput,
} from '../domain/repositories/statistic.repository';

type ProviderRow = typeof dataProviders.$inferSelect;
type StatisticRow = typeof dataStatistics.$inferSelect;
type CategoryRow = typeof statisticCategories.$inferSelect;

/** Filter daftar publik: hanya `join.local.entity`; legacy entity NULL = kecamatan saja. */
function sqlGeoScopeCatalogFilter(scope: StatisticGeoEntity): SQL {
  const entityExpr = sql`json_extract(${dataStatistics.astJson}, '$.join.local.entity')`;
  if (scope === 'kabupaten') {
    return sql`${entityExpr} = 'kabupaten'`;
  }
  if (scope === 'desa') {
    return sql`${entityExpr} = 'desa'`;
  }
  return or(sql`${entityExpr} = 'kecamatan'`, sql`${entityExpr} IS NULL`)!;
}

function mapProvider(row: ProviderRow): DataProvider {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    logoUrl: row.logoUrl ?? null,
    description: row.description ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function mapCategory(row: CategoryRow): StatisticCategory {
  return {
    id: row.id,
    slug: row.slug,
    label: row.label,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function mapCategoryRef(row: CategoryRow | null | undefined): StatisticCategoryRef | null {
  if (!row) return null;
  return { slug: row.slug, label: row.label };
}

function mapStatistic(row: StatisticRow): DataStatistic {
  return {
    id: row.id,
    slug: row.slug,
    providerId: row.providerId,
    categoryId: row.categoryId ?? null,
    enabled: row.enabled === 1,
    geoScope: row.geoScope as DataStatistic['geoScope'],
    outputKind: row.outputKind as DataStatistic['outputKind'],
    chartType: row.chartType as StatisticChartType,
    mapVersion: row.mapVersion,
    sourceAdapter: row.sourceAdapter,
    sourceUrl: row.sourceUrl,
    sourcePageUrl: row.sourcePageUrl,
    rowsPath: row.rowsPath,
    metadataTitle: row.metadataTitle,
    titleTemplate: row.titleTemplate,
    astJson: row.astJson,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function isUniqueError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes('UNIQUE') || msg.includes('unique');
}

function withProviderCategory(
  statistic: StatisticRow,
  provider: ProviderRow,
  category: CategoryRow | null | undefined,
): DataStatisticWithProvider {
  return {
    ...mapStatistic(statistic),
    provider: mapProvider(provider),
    category: mapCategoryRef(category),
  };
}

export class StatisticRepositoryImpl implements StatisticRepository {
  constructor(private readonly db: AppDatabase) {}

  async listCategories(): Promise<StatisticCategory[]> {
    const rows = await this.db
      .select()
      .from(statisticCategories)
      .orderBy(statisticCategories.sortOrder, statisticCategories.label);
    return rows.map(mapCategory);
  }

  async findCategoryById(id: string): Promise<StatisticCategory | null> {
    const [row] = await this.db
      .select()
      .from(statisticCategories)
      .where(eq(statisticCategories.id, id))
      .limit(1);
    return row ? mapCategory(row) : null;
  }

  async findCategoryBySlug(slug: string): Promise<StatisticCategory | null> {
    const [row] = await this.db
      .select()
      .from(statisticCategories)
      .where(eq(statisticCategories.slug, slug))
      .limit(1);
    return row ? mapCategory(row) : null;
  }

  async countStatisticsUsingCategory(categoryId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(dataStatistics)
      .where(eq(dataStatistics.categoryId, categoryId));
    return Number(row?.n ?? 0);
  }

  async createCategory(input: CreateStatisticCategoryInput): Promise<StatisticCategory> {
    const id = generateId();
    try {
      await this.db.insert(statisticCategories).values({
        id,
        slug: input.slug,
        label: input.label,
        sortOrder: input.sortOrder ?? 0,
      });
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictError('CATEGORY_SLUG_TAKEN', 'Slug kategori sudah dipakai');
      }
      throw e;
    }
    const created = await this.findCategoryById(id);
    if (!created) throw new Error('Category create gagal');
    return created;
  }

  async updateCategory(input: UpdateStatisticCategoryInput): Promise<StatisticCategory | null> {
    const existing = await this.findCategoryById(input.id);
    if (!existing) return null;
    const values: Partial<typeof statisticCategories.$inferInsert> = { updatedAt: new Date() };
    if (input.slug !== undefined) values.slug = input.slug;
    if (input.label !== undefined) values.label = input.label;
    if (input.sortOrder !== undefined) values.sortOrder = input.sortOrder;
    try {
      await this.db
        .update(statisticCategories)
        .set(values)
        .where(eq(statisticCategories.id, input.id));
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictError('CATEGORY_SLUG_TAKEN', 'Slug kategori sudah dipakai');
      }
      throw e;
    }
    return this.findCategoryById(input.id);
  }

  async deleteCategory(id: string): Promise<boolean> {
    const n = await this.countStatisticsUsingCategory(id);
    if (n > 0) return false;
    const res = await this.db
      .delete(statisticCategories)
      .where(eq(statisticCategories.id, id));
    return (res.rowsAffected ?? 0) > 0;
  }

  async createProvider(input: CreateDataProviderInput): Promise<DataProvider> {
    const id = generateId();
    await this.db.insert(dataProviders).values({
      id,
      name: input.name,
      url: input.url,
      logoUrl: input.logoUrl ?? null,
      description: input.description ?? null,
    });
    const created = await this.findProviderById(id);
    if (!created) throw new Error('Provider create gagal');
    return created;
  }

  async updateProvider(input: UpdateDataProviderInput): Promise<DataProvider | null> {
    const existing = await this.findProviderById(input.id);
    if (!existing) return null;
    const values: Partial<typeof dataProviders.$inferInsert> = { updatedAt: new Date() };
    if (input.name !== undefined) values.name = input.name;
    if (input.url !== undefined) values.url = input.url;
    if (input.logoUrl !== undefined) values.logoUrl = input.logoUrl;
    if (input.description !== undefined) values.description = input.description;
    await this.db.update(dataProviders).set(values).where(eq(dataProviders.id, input.id));
    return this.findProviderById(input.id);
  }

  async findProviderById(id: string): Promise<DataProvider | null> {
    const [row] = await this.db
      .select()
      .from(dataProviders)
      .where(eq(dataProviders.id, id))
      .limit(1);
    return row ? mapProvider(row) : null;
  }

  async listProviders(): Promise<DataProvider[]> {
    const rows = await this.db.select().from(dataProviders).orderBy(desc(dataProviders.createdAt));
    return rows.map(mapProvider);
  }

  async findExistingSlugs(candidates: string[]): Promise<Set<string>> {
    if (candidates.length === 0) return new Set();
    const rows = await this.db
      .select({ slug: dataStatistics.slug })
      .from(dataStatistics)
      .where(inArray(dataStatistics.slug, candidates));
    return new Set(rows.map((row) => row.slug));
  }

  async createStatistic(input: CreateDataStatisticInput & { slug: string }): Promise<DataStatistic> {
    const id = generateId();
    try {
      await this.db.insert(dataStatistics).values({
        id,
        slug: input.slug,
        providerId: input.providerId,
        categoryId: input.categoryId ?? null,
        enabled: input.enabled ? 1 : 0,
        geoScope: input.geoScope,
        outputKind: input.outputKind,
        chartType: input.chartType,
        mapVersion: input.mapVersion ?? 1,
        sourceAdapter: input.sourceAdapter,
        sourceUrl: input.sourceUrl,
        sourcePageUrl: input.sourcePageUrl?.trim() ?? '',
        rowsPath: input.rowsPath ?? 'data',
        metadataTitle: input.metadataTitle,
        titleTemplate: input.titleTemplate,
        astJson: input.astJson,
      });
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictError('STATISTIC_SLUG_TAKEN', 'Slug statistik sudah dipakai');
      }
      throw e;
    }
    const created = await this.findStatisticById(id);
    if (!created) throw new Error('Statistic create gagal');
    return created;
  }

  async updateStatistic(input: UpdateDataStatisticInput): Promise<DataStatistic | null> {
    const existing = await this.findStatisticById(input.id);
    if (!existing) return null;
    const values: Partial<typeof dataStatistics.$inferInsert> = { updatedAt: new Date() };
    if (input.providerId !== undefined) values.providerId = input.providerId;
    if (input.categoryId !== undefined) values.categoryId = input.categoryId;
    if (input.enabled !== undefined) values.enabled = input.enabled ? 1 : 0;
    if (input.geoScope !== undefined) values.geoScope = input.geoScope;
    if (input.outputKind !== undefined) values.outputKind = input.outputKind;
    if (input.chartType !== undefined) values.chartType = input.chartType;
    if (input.mapVersion !== undefined) values.mapVersion = input.mapVersion;
    if (input.sourceAdapter !== undefined) values.sourceAdapter = input.sourceAdapter;
    if (input.sourceUrl !== undefined) values.sourceUrl = input.sourceUrl;
    if (input.sourcePageUrl !== undefined) {
      values.sourcePageUrl = input.sourcePageUrl.trim();
    }
    if (input.rowsPath !== undefined) values.rowsPath = input.rowsPath;
    if (input.metadataTitle !== undefined) values.metadataTitle = input.metadataTitle;
    if (input.titleTemplate !== undefined) values.titleTemplate = input.titleTemplate;
    if (input.astJson !== undefined) values.astJson = input.astJson;
    try {
      await this.db.update(dataStatistics).set(values).where(eq(dataStatistics.id, input.id));
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictError('STATISTIC_SLUG_TAKEN', 'Slug statistik sudah dipakai');
      }
      throw e;
    }
    return this.findStatisticById(input.id);
  }

  async findStatisticById(id: string): Promise<DataStatistic | null> {
    const [row] = await this.db
      .select()
      .from(dataStatistics)
      .where(eq(dataStatistics.id, id))
      .limit(1);
    return row ? mapStatistic(row) : null;
  }

  async findStatisticBySlug(slug: string): Promise<DataStatisticWithProvider | null> {
    const [row] = await this.db
      .select({
        statistic: dataStatistics,
        provider: dataProviders,
        category: statisticCategories,
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .leftJoin(statisticCategories, eq(dataStatistics.categoryId, statisticCategories.id))
      .where(eq(dataStatistics.slug, slug))
      .limit(1);
    if (!row) return null;
    return withProviderCategory(row.statistic, row.provider, row.category);
  }

  async listEnabledStatisticsPage(
    input: ListEnabledStatisticsPageInput,
  ): Promise<ListEnabledStatisticsPageResult> {
    const conds: SQL[] = [eq(dataStatistics.enabled, 1)];
    if (input.geoScope) {
      conds.push(sqlGeoScopeCatalogFilter(input.geoScope));
    }
    if (input.categorySlug) {
      conds.push(eq(statisticCategories.slug, input.categorySlug));
    }
    const rawQ = input.q?.trim();
    // Relevansi: kecocokan di judul (0) di atas kecocokan hanya di provider (1).
    // Tanpa q semua rank 0 = urut terbaru saja.
    let rank: SQL = sql`0`;
    if (rawQ) {
      const pattern = `%${rawQ.replace(/[\\%_]/g, (m) => `\\${m}`).toLowerCase()}%`;
      const like = (col: SQLWrapper) => sql`${col} like ${pattern} escape '\\'`;
      // Placeholder {name} bukan teks judul yang bisa dicari.
      const titleHit = or(
        like(sql`lower(${dataStatistics.metadataTitle})`),
        like(sql`lower(replace(${dataStatistics.titleTemplate}, '{name}', ''))`),
      )!;
      conds.push(or(titleHit, like(sql`lower(${dataProviders.name})`))!);
      rank = sql`case when ${titleHit} then 0 else 1 end`;
    }
    // Cursor opaque `rank.createdAtMs.id` dibawa balik dari baris terakhir
    // (tanpa query tambahan). Rusak = halaman kosong, bukan halaman 1.
    if (input.before) {
      const m = /^([01])\.(\d{1,15})\.([^.]{1,64})$/.exec(input.before);
      if (!m) return { items: [], nextCursor: null };
      const cRank = Number(m[1]);
      const cAt = new Date(Number(m[2]));
      const cId = m[3]!;
      conds.push(
        or(
          sql`${rank} > ${cRank}`,
          and(
            sql`${rank} = ${cRank}`,
            or(
              lt(dataStatistics.createdAt, cAt),
              and(eq(dataStatistics.createdAt, cAt), lt(dataStatistics.id, cId)),
            ),
          ),
        )!,
      );
    }
    const rows = await this.db
      .select({
        statistic: dataStatistics,
        provider: dataProviders,
        category: statisticCategories,
        rank: sql<number>`${rank}`.as('rel'),
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .leftJoin(statisticCategories, eq(dataStatistics.categoryId, statisticCategories.id))
      .where(and(...conds))
      .orderBy(sql`rel asc`, desc(dataStatistics.createdAt), desc(dataStatistics.id))
      .limit(input.limit + 1);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const items = page.map((r) =>
      withProviderCategory(r.statistic, r.provider, r.category),
    );
    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        hasMore && last
          ? `${Number(last.rank)}.${last.statistic.createdAt.getTime()}.${last.statistic.id}`
          : null,
    };
  }

  async listEnabledCategoryFacets(): Promise<StatisticCategoryFacet[]> {
    const rows = await this.db
      .select({
        slug: statisticCategories.slug,
        label: statisticCategories.label,
        sortOrder: statisticCategories.sortOrder,
        count: sql<number>`count(${dataStatistics.id})`.as('cnt'),
      })
      .from(statisticCategories)
      .innerJoin(dataStatistics, eq(dataStatistics.categoryId, statisticCategories.id))
      .where(eq(dataStatistics.enabled, 1))
      .groupBy(statisticCategories.id)
      .orderBy(statisticCategories.sortOrder, statisticCategories.label);
    return rows.map((r) => ({
      slug: r.slug,
      label: r.label,
      count: Number(r.count),
    }));
  }

  async listAllStatistics(): Promise<DataStatisticWithProvider[]> {
    const rows = await this.db
      .select({
        statistic: dataStatistics,
        provider: dataProviders,
        category: statisticCategories,
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .leftJoin(statisticCategories, eq(dataStatistics.categoryId, statisticCategories.id))
      .orderBy(desc(dataStatistics.createdAt));
    return rows.map((r) => withProviderCategory(r.statistic, r.provider, r.category));
  }
}
