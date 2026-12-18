import { and, desc, eq, inArray, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  dataProviders,
  dataStatistics,
} from '@/shared/database/drizzle/schema/data-statistics.schema';
import { ConflictError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import type { StatisticChartType } from '../domain/ast';
import type { StatisticGeoEntity } from '../domain/ast-v2';
import type {
  DataProvider,
  DataStatistic,
  DataStatisticWithProvider,
} from '../domain/entities/statistic.entity';
import type {
  CreateDataProviderInput,
  CreateDataStatisticInput,
  ListEnabledStatisticsPageInput,
  ListEnabledStatisticsPageResult,
  StatisticRepository,
  UpdateDataProviderInput,
  UpdateDataStatisticInput,
} from '../domain/repositories/statistic.repository';

type ProviderRow = typeof dataProviders.$inferSelect;
type StatisticRow = typeof dataStatistics.$inferSelect;

/** Filter daftar publik: legacy tanpa join.entity = kecamatan, bukan ikut kolom kabupaten salah. */
function sqlGeoScopeCatalogFilter(scope: StatisticGeoEntity): SQL {
  const entityExpr = sql`json_extract(${dataStatistics.astJson}, '$.join.local.entity')`;
  if (scope === 'kabupaten') {
    return sql`${entityExpr} = 'kabupaten'`;
  }
  if (scope === 'desa') {
    return or(eq(dataStatistics.geoScope, 'desa'), sql`${entityExpr} = 'desa'`)!;
  }
  return or(
    sql`${entityExpr} = 'kecamatan'`,
    and(sql`${entityExpr} IS NULL`, sql`${dataStatistics.geoScope} != 'desa'`),
  )!;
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

function mapStatistic(row: StatisticRow): DataStatistic {
  return {
    id: row.id,
    slug: row.slug,
    providerId: row.providerId,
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

export class StatisticRepositoryImpl implements StatisticRepository {
  constructor(private readonly db: AppDatabase) {}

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
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .where(eq(dataStatistics.slug, slug))
      .limit(1);
    if (!row) return null;
    return { ...mapStatistic(row.statistic), provider: mapProvider(row.provider) };
  }

  async listEnabledStatisticsPage(
    input: ListEnabledStatisticsPageInput,
  ): Promise<ListEnabledStatisticsPageResult> {
    const conds: SQL[] = [eq(dataStatistics.enabled, 1)];
    if (input.geoScope) {
      conds.push(sqlGeoScopeCatalogFilter(input.geoScope));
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
        rank: sql<number>`${rank}`.as('rel'),
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .where(and(...conds))
      .orderBy(sql`rel asc`, desc(dataStatistics.createdAt), desc(dataStatistics.id))
      .limit(input.limit + 1);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const items = page.map((r) => ({
      ...mapStatistic(r.statistic),
      provider: mapProvider(r.provider),
    }));
    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        hasMore && last
          ? `${Number(last.rank)}.${last.statistic.createdAt.getTime()}.${last.statistic.id}`
          : null,
    };
  }

  async listAllStatistics(): Promise<DataStatisticWithProvider[]> {
    const rows = await this.db
      .select({
        statistic: dataStatistics,
        provider: dataProviders,
      })
      .from(dataStatistics)
      .innerJoin(dataProviders, eq(dataStatistics.providerId, dataProviders.id))
      .orderBy(desc(dataStatistics.createdAt));
    return rows.map((r) => ({ ...mapStatistic(r.statistic), provider: mapProvider(r.provider) }));
  }
}
