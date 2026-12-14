import { attachCommentRepliesTwoLevel } from '@/shared/comment/comment-threading';
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  max,
  or,
  sql,
} from "drizzle-orm";
import type { AppDatabase } from "@/shared/database/drizzle/client";
import { authorNotBlockedByViewer } from "@/shared/database/drizzle/user-block-filter";
import {
  placeAliases,
  placeImages,
  places,
} from "@/shared/database/drizzle/schema/places.schema";
import {
  placeComments,
  placeCommentRevisions,
} from "@/shared/database/drizzle/schema/place-comments.schema";
import { users } from "@/shared/database/drizzle/schema/users.schema";
import { highestUserRoleSql } from "@/shared/database/highest-user-role-sql";
import { placeViews } from "@/shared/database/drizzle/schema/place-views.schema";
import { usahas } from "@/shared/database/drizzle/schema/usahas.schema";
import { usahaCategories } from "@/shared/database/drizzle/schema/usaha-categories.schema";
import { searchDayWib } from "@/shared/database/drizzle/schema/search-daily.schema";
import { ilikeCompat } from "@/shared/database/drizzle/ilike-compat";
import { generateId } from "@/shared/utils/ulid";
import { ConflictError } from "@/shared/errors/app-error";
import type {
  Place,
  PlaceImage,
  PlaceImageAttribution,
  PlaceRelatedCard,
  PlaceRelation,
  PlaceSource,
} from "../domain/entities/place.entity";
import type {
  CreatePlaceInput,
  ListPlacesInput,
  ListPlacesResult,
  PlaceImageInput,
  PlaceRepository,
  PlaceViewReport,
  UpdatePlaceInput,
  NewPlaceCommentInput,
  PlaceCommentListFilter,
} from "../domain/repositories/place.repository";
import {
  entityCommentAudioInsertValues,
  entityCommentImageInsertValues,
  toEntityCommentAudio,
  toEntityCommentImage,
} from '@/shared/comment/entity-comment-media';
import type { PlaceComment } from "../domain/entities/place.entity";
import type { CursorPage } from "@/modules/word/domain/repositories/word.repository";
import { resolvePublicAuthor } from "@/shared/utils/resolve-public-author";
import { activeSponsorTierSql } from '@/shared/database/active-sponsor-sql';

type PlaceRow = typeof places.$inferSelect;
type ImageRow = typeof placeImages.$inferSelect;

const COMMENT_REVISION_CAP = 50;

type PlaceCommentRow = typeof placeComments.$inferSelect;

function toPlaceComment(
  row: PlaceCommentRow,
  meta: {
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    userRole: string | null;
    sponsorTier: string | null;
    displayedRoleBadge: string | null;
    authorDeletedAt: Date | null;
    isEdited: boolean;
  },
): PlaceComment {
  return {
    id: row.id,
    placeId: row.placeId,
    parentId: row.parentId ?? null,
    userId: row.userId,
    username: meta.authorDeletedAt ? null : meta.username,
    displayName: meta.authorDeletedAt ? null : meta.displayName,
    avatarUrl: meta.authorDeletedAt ? null : meta.avatarUrl,
    userRole: meta.authorDeletedAt ? null : meta.userRole,
    sponsorTier: meta.authorDeletedAt ? null : (meta.sponsorTier ?? null),
    displayedRoleBadge: meta.authorDeletedAt ? null : (meta.displayedRoleBadge ?? null),
    authorDeletedAt: meta.authorDeletedAt,
    body: row.body,
    stickerId: row.stickerId ?? null,
    audio: toEntityCommentAudio(row),
    image: toEntityCommentImage(row),
    status: row.status,
    isEdited: meta.isEdited,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function parseSources(raw: string): PlaceSource[] {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (s): s is PlaceSource =>
        !!s &&
        typeof s === "object" &&
        typeof (s as PlaceSource).name === "string" &&
        typeof (s as PlaceSource).address === "string",
    );
  } catch {
    return [];
  }
}

function parseRelated(raw: string | null | undefined): PlaceRelation[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: PlaceRelation[] = [];
    for (const item of v) {
      if (!item || typeof item !== "object") continue;
      const kind = (item as PlaceRelation).kind;
      const slug = (item as PlaceRelation).slug;
      const id = (item as PlaceRelation).id;
      if (
        typeof kind === "string" &&
        kind.length > 0 &&
        typeof slug === "string" &&
        slug
      ) {
        out.push({
          kind: kind as PlaceRelation["kind"],
          slug,
          ...(typeof id === "string" && id ? { id } : {}),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function parseAttribution(raw: string | null): PlaceImageAttribution | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as PlaceImageAttribution;
    if (!v || typeof v.name !== "string") return null;
    return v;
  } catch {
    return null;
  }
}

function visibleImagesOf(placeId: string) {
  return and(eq(placeImages.placeId, placeId), isNull(placeImages.hiddenAt));
}

function mapImage(row: ImageRow): PlaceImage {
  return {
    id: row.id,
    url: row.url,
    isMain: !!row.isMain,
    sortOrder: row.sortOrder,
    attribution: parseAttribution(row.attributionJson),
  };
}

const MAX_PLACE_ALIASES = 10;
const MAX_PLACE_ALIAS_LEN = 80;

/** trim + lower + collapse whitespace - kunci search & dedupe (#451). */
export function normalizePlaceAliasKey(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Normalisasi daftar alias tulis: buang kosong, potong panjang, dedupe by key.
 * `name` simpan bentuk tampil (whitespace collapsed, case tetap).
 */
export function normalizePlaceAliases(
  input: string[] | undefined,
): Array<{ name: string; nameNormalized: string }> {
  if (!input || input.length === 0) return [];
  const seen = new Set<string>();
  const out: Array<{ name: string; nameNormalized: string }> = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name || name.length > MAX_PLACE_ALIAS_LEN) continue;
    const nameNormalized = name.toLowerCase();
    if (seen.has(nameNormalized)) continue;
    seen.add(nameNormalized);
    out.push({ name, nameNormalized });
    if (out.length >= MAX_PLACE_ALIASES) break;
  }
  return out;
}

function mapPlace(
  row: PlaceRow,
  images: PlaceImage[],
  alternativeNames: string[] = [],
): Place {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    type: row.type ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    mapsUrl: row.mapsUrl ?? null,
    shortDescription: row.shortDescription,
    regionId: row.regionId ?? null,
    villageId: row.villageId ?? null,
    hours: row.hours ?? null,
    contact: row.contact ?? null,
    authorId: row.authorId ?? null,
    author: null,
    sources: parseSources(row.sourcesJson),
    related: parseRelated(row.relatedJson),
    alternativeNames,
    images,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

async function loadAliasesForPlaces(
  db: AppDatabase,
  placeIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (placeIds.length === 0) return map;
  const rows = await db
    .select({
      placeId: placeAliases.placeId,
      name: placeAliases.name,
    })
    .from(placeAliases)
    .where(inArray(placeAliases.placeId, placeIds))
    .orderBy(placeAliases.name);
  for (const row of rows) {
    const list = map.get(row.placeId) ?? [];
    list.push(row.name);
    map.set(row.placeId, list);
  }
  return map;
}

/** Tx create/update atau AppDatabase - cukup delete + insert. */
type PlaceAliasWriter = {
  delete: AppDatabase['delete'];
  insert: AppDatabase['insert'];
};

async function replaceAliases(
  tx: PlaceAliasWriter,
  placeId: string,
  names: string[] | undefined,
): Promise<void> {
  const aliases = normalizePlaceAliases(names);
  await tx.delete(placeAliases).where(eq(placeAliases.placeId, placeId));
  if (aliases.length === 0) return;
  await tx.insert(placeAliases).values(
    aliases.map((a) => ({
      id: generateId(),
      placeId,
      name: a.name,
      nameNormalized: a.nameNormalized,
    })),
  );
}

function normalizeImages(images: PlaceImageInput[]): PlaceImageInput[] {
  if (images.length === 0) return [];
  let sawMain = false;
  return images
    .map((img, i) => {
      const wantMain = img.isMain === true && !sawMain;
      if (wantMain) sawMain = true;
      return {
        ...img,
        isMain:
          wantMain || (!sawMain && i === 0 && images.every((x) => !x.isMain)),
        sortOrder: img.sortOrder ?? i,
      };
    })
    .map((img, i, arr) => {
      // Pastikan tepat satu main: true pertama menang; tanpa true = index 0.
      if (!arr.some((x) => x.isMain) && i === 0)
        return { ...img, isMain: true };
      if (img.isMain && arr.findIndex((x) => x.isMain) !== i)
        return { ...img, isMain: false };
      return img;
    });
}

async function loadImagesForPlaces(
  db: AppDatabase,
  placeIds: string[],
  coverOnly = false,
): Promise<Map<string, PlaceImage[]>> {
  const map = new Map<string, PlaceImage[]>();
  if (placeIds.length === 0) return map;
  const rows = await db
    .select()
    .from(placeImages)
    .where(
      coverOnly
        ? and(
            inArray(placeImages.placeId, placeIds),
            eq(placeImages.isMain, true),
            isNull(placeImages.hiddenAt),
          )
        : and(
            inArray(placeImages.placeId, placeIds),
            isNull(placeImages.hiddenAt),
          ),
    )
    .orderBy(placeImages.sortOrder);
  for (const row of rows) {
    const list = map.get(row.placeId) ?? [];
    list.push(mapImage(row));
    map.set(row.placeId, list);
  }

  // List publik = isMain saja. Legacy / bug unggah lama bisa punya foto
  // visible tanpa is_main → listing kosong padahal detail ada galeri.
  // Fallback: foto visible pertama (sort_order) sebagai cover wire.
  if (coverOnly) {
    const missing = placeIds.filter((id) => (map.get(id)?.length ?? 0) === 0);
    if (missing.length > 0) {
      const fallbacks = await db
        .select()
        .from(placeImages)
        .where(
          and(
            inArray(placeImages.placeId, missing),
            isNull(placeImages.hiddenAt),
          ),
        )
        .orderBy(placeImages.sortOrder);
      for (const row of fallbacks) {
        if (map.has(row.placeId)) continue;
        const img = mapImage(row);
        map.set(row.placeId, [{ ...img, isMain: true }]);
      }
    }
  }
  return map;
}

export class PlaceRepositoryImpl implements PlaceRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: CreatePlaceInput): Promise<Place> {
    const id = input.id ?? generateId();
    const images = normalizeImages(input.images ?? []);
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(places).values({
          id,
          slug: input.slug,
          name: input.name,
          category: input.category,
          type: input.type ?? null,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          mapsUrl: input.mapsUrl ?? null,
          shortDescription: input.shortDescription,
          regionId: input.regionId ?? null,
          villageId: input.villageId ?? null,
          hours: input.hours ?? null,
          contact: input.contact ?? null,
          authorId: input.authorId ?? null,
          sourcesJson: JSON.stringify(input.sources ?? []),
          relatedJson: JSON.stringify(input.related ?? []),
          status: input.status ?? "published",
        });
        if (images.length > 0) {
          await tx.insert(placeImages).values(
            images.map((img, i) => ({
              id: generateId(),
              placeId: id,
              url: img.url,
              isMain: !!img.isMain,
              sortOrder: img.sortOrder ?? i,
              attributionJson: img.attribution
                ? JSON.stringify(img.attribution)
                : null,
            })),
          );
        }
        await replaceAliases(tx, id, input.alternativeNames);
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("UNIQUE") || msg.includes("unique")) {
        throw new ConflictError("SLUG_TAKEN", "Slug place sudah dipakai");
      }
      throw e;
    }
    const created = await this.findById(id);
    if (!created) throw new Error("Place create gagal - row tidak ketemu");
    return created;
  }

  async update(input: UpdatePlaceInput): Promise<Place | null> {
    const existing = await this.findById(input.id);
    if (!existing) return null;
    const values: Partial<typeof places.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.slug !== undefined) values.slug = input.slug;
    if (input.name !== undefined) values.name = input.name;
    if (input.category !== undefined) values.category = input.category;
    if (input.type !== undefined) values.type = input.type;
    if (input.lat !== undefined) values.lat = input.lat;
    if (input.lng !== undefined) values.lng = input.lng;
    if (input.mapsUrl !== undefined) values.mapsUrl = input.mapsUrl;
    if (input.shortDescription !== undefined)
      values.shortDescription = input.shortDescription;
    if (input.regionId !== undefined) values.regionId = input.regionId;
    if (input.villageId !== undefined) values.villageId = input.villageId;
    if (input.hours !== undefined) values.hours = input.hours;
    if (input.contact !== undefined) values.contact = input.contact;
    if (input.authorId !== undefined) values.authorId = input.authorId;
    if (input.sources !== undefined)
      values.sourcesJson = JSON.stringify(input.sources);
    if (input.related !== undefined)
      values.relatedJson = JSON.stringify(input.related);
    if (input.status !== undefined) values.status = input.status;

    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(places)
          .set(values)
          .where(and(eq(places.id, input.id), isNull(places.deletedAt)));
        if (input.images !== undefined) {
          await tx.delete(placeImages).where(eq(placeImages.placeId, input.id));
          const images = normalizeImages(input.images);
          if (images.length > 0) {
            await tx.insert(placeImages).values(
              images.map((img, i) => ({
                id: generateId(),
                placeId: input.id,
                url: img.url,
                isMain: !!img.isMain,
                sortOrder: img.sortOrder ?? i,
                attributionJson: img.attribution
                  ? JSON.stringify(img.attribution)
                  : null,
              })),
            );
          }
        }
        if (input.alternativeNames !== undefined) {
          await replaceAliases(tx, input.id, input.alternativeNames);
        }
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("UNIQUE") || msg.includes("unique")) {
        throw new ConflictError("SLUG_TAKEN", "Slug place sudah dipakai");
      }
      throw e;
    }
    return this.findById(input.id);
  }

  async softDelete(id: string): Promise<boolean> {
    const rows = await this.db
      .update(places)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(places.id, id), isNull(places.deletedAt)))
      .returning({ id: places.id });
    return rows.length > 0;
  }

  async findById(id: string): Promise<Place | null> {
    const [row] = await this.db
      .select()
      .from(places)
      .where(and(eq(places.id, id), isNull(places.deletedAt)))
      .limit(1);
    if (!row) return null;
    const imgs = await loadImagesForPlaces(this.db, [row.id]);
    const aliases = await loadAliasesForPlaces(this.db, [row.id]);
    return mapPlace(
      row,
      imgs.get(row.id) ?? [],
      aliases.get(row.id) ?? [],
    );
  }

  async findBySlug(
    slug: string,
    opts?: { publicOnly?: boolean },
  ): Promise<Place | null> {
    const conds = [eq(places.slug, slug), isNull(places.deletedAt)];
    if (opts?.publicOnly) conds.push(eq(places.status, "published"));
    const [row] = await this.db
      .select()
      .from(places)
      .where(and(...conds))
      .limit(1);
    if (!row) return null;
    const imgs = await loadImagesForPlaces(this.db, [row.id]);
    const aliases = await loadAliasesForPlaces(this.db, [row.id]);
    const place = mapPlace(
      row,
      imgs.get(row.id) ?? [],
      aliases.get(row.id) ?? [],
    );
    place.author = await resolvePublicAuthor(this.db, place.authorId);
    return place;
  }

  async findBySlugAny(slug: string): Promise<Place | null> {
    return this.findBySlug(slug, { publicOnly: false });
  }

  async existingSlugs(slugs: string[]): Promise<Set<string>> {
    if (slugs.length === 0) return new Set();
    const rows = await this.db
      .select({ slug: places.slug })
      .from(places)
      .where(inArray(places.slug, slugs));
    return new Set(rows.map((r) => r.slug));
  }

  async list(input: ListPlacesInput): Promise<ListPlacesResult> {
    const conds = [isNull(places.deletedAt)];
    if (input.publicOnly) conds.push(eq(places.status, "published"));
    else if (input.status) conds.push(eq(places.status, input.status));
    if (input.category) conds.push(eq(places.category, input.category));
    if (input.type) conds.push(eq(places.type, input.type));
    if (input.regionId) conds.push(eq(places.regionId, input.regionId));
    if (input.villageUnset) conds.push(isNull(places.villageId));
    else if (input.villageId) conds.push(eq(places.villageId, input.villageId));
    if (input.q?.trim()) {
      const rawQ = input.q.trim();
      const q = `%${rawQ}%`;
      const aliasKey = normalizePlaceAliasKey(rawQ);
      const aliasPrefix = `${aliasKey}%`;
      // Alias: exact / prefix on name_normalized (index-friendly).
      // Nama resmi tetap substring LIKE seperti sebelumnya.
      conds.push(
        or(
          ilikeCompat(places.name, q),
          ilikeCompat(places.slug, q),
          sql`exists (
            select 1 from place_aliases pa
            where pa.place_id = ${places.id}
              and (
                pa.name_normalized = ${aliasKey}
                or pa.name_normalized like ${aliasPrefix}
              )
          )`,
        )!,
      );
    }
    // Keyset harus cocok dengan ORDER BY (created_at, id) DESC. Filter
    // `id < before` saja salah saat created_at dan ULID id tidak sejajar
    // (import/backfill) - halaman berikutnya bisa overlap item sebelumnya.
    // Cursor tidak ketemu → halaman kosong (jangan jatuh ke page 1).
    if (input.before) {
      const [cursor] = await this.db
        .select({ id: places.id, createdAt: places.createdAt })
        .from(places)
        .where(eq(places.id, input.before))
        .limit(1);
      if (!cursor) {
        return { items: [], nextCursor: null };
      }
      conds.push(
        or(
          lt(places.createdAt, cursor.createdAt),
          and(eq(places.createdAt, cursor.createdAt), lt(places.id, cursor.id)),
        )!,
      );
    }

    const rows = await this.db
      .select()
      .from(places)
      .where(and(...conds))
      .orderBy(desc(places.createdAt), desc(places.id))
      .limit(input.limit + 1);

    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const pageIds = page.map((r) => r.id);
    const imgs = await loadImagesForPlaces(
      this.db,
      pageIds,
      input.publicOnly === true,
    );
    const aliases = await loadAliasesForPlaces(this.db, pageIds);
    const items = page.map((r) =>
      mapPlace(r, imgs.get(r.id) ?? [], aliases.get(r.id) ?? []),
    );
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1].id : null,
    };
  }

  async listImages(
    placeId: string,
    offset: number,
    limit: number,
  ): Promise<{ items: PlaceImage[]; total: number }> {
    const [totalRow] = await this.db
      .select({ total: count() })
      .from(placeImages)
      .where(visibleImagesOf(placeId));
    const rows = await this.db
      .select()
      .from(placeImages)
      .where(visibleImagesOf(placeId))
      .orderBy(placeImages.sortOrder)
      .limit(limit)
      .offset(offset);
    return { items: rows.map(mapImage), total: totalRow?.total ?? 0 };
  }

  async appendImages(
    placeId: string,
    images: PlaceImageInput[],
  ): Promise<void> {
    if (images.length === 0) return;
    await this.db.transaction(async (tx) => {
      // Cover list publik = isMain saja. Kalau place belum punya cover
      // visible, heal dulu foto lama tanpa is_main; kalau kosong, foto
      // pertama batch baru jadi cover (unggah #187 / approve usulan).
      const [existingMain] = await tx
        .select({ id: placeImages.id })
        .from(placeImages)
        .where(
          and(
            eq(placeImages.placeId, placeId),
            eq(placeImages.isMain, true),
            isNull(placeImages.hiddenAt),
          ),
        )
        .limit(1);
      let needCover = existingMain == null;

      if (needCover) {
        const [orphan] = await tx
          .select({ id: placeImages.id })
          .from(placeImages)
          .where(
            and(
              eq(placeImages.placeId, placeId),
              isNull(placeImages.hiddenAt),
            ),
          )
          .orderBy(placeImages.sortOrder)
          .limit(1);
        if (orphan) {
          await tx
            .update(placeImages)
            .set({ isMain: true })
            .where(eq(placeImages.id, orphan.id));
          needCover = false;
        }
      }

      const [row] = await tx
        .select({ top: max(placeImages.sortOrder) })
        .from(placeImages)
        .where(eq(placeImages.placeId, placeId));
      const start = (row?.top ?? -1) + 1;
      await tx.insert(placeImages).values(
        images.map((img, i) => ({
          id: generateId(),
          placeId,
          url: img.url,
          isMain: needCover && i === 0,
          sortOrder: start + i,
          attributionJson: img.attribution
            ? JSON.stringify(img.attribution)
            : null,
          createdAt: new Date(),
        })),
      );
      await tx
        .update(places)
        .set({ updatedAt: new Date() })
        .where(eq(places.id, placeId));
    });
  }

  /** #187: takedown admin. Idempoten; null = foto tak ada / sudah disembunyikan. */
  async hideImage(
    placeId: string,
    imageId: string,
  ): Promise<{ url: string } | null> {
    const rows = await this.db
      .update(placeImages)
      .set({ hiddenAt: new Date() })
      .where(
        and(
          eq(placeImages.id, imageId),
          eq(placeImages.placeId, placeId),
          isNull(placeImages.hiddenAt),
        ),
      )
      .returning({ url: placeImages.url });
    return rows[0] ?? null;
  }

  async countUploadsSince(
    placeId: string,
    authorId: string,
    since: Date,
  ): Promise<number> {
    const rows = await this.db
      .select({
        attributionJson: placeImages.attributionJson,
        createdAt: placeImages.createdAt,
      })
      .from(placeImages)
      .where(
        and(
          eq(placeImages.placeId, placeId),
          gte(placeImages.createdAt, since),
        ),
      );
    return rows.filter(
      (row) => parseAttribution(row.attributionJson)?.authorId === authorId,
    ).length;
  }

  async resolveRelated(related: PlaceRelation[]): Promise<PlaceRelatedCard[]> {
    const placeSlugs = related
      .filter((r) => r.kind === "place")
      .map((r) => r.slug);
    const usahaSlugs = related
      .filter((r) => r.kind === "usaha")
      .map((r) => r.slug);
    const found = new Map<string, PlaceRelatedCard>();
    const usahaFound = new Map<string, PlaceRelatedCard>();
    if (usahaSlugs.length > 0) {
      // Satu query batch (rule #26: JOIN/IN, bukan N panggilan).
      const rows = await this.db
        .select({
          slug: usahas.slug,
          name: usahas.name,
          coverUrl: usahas.coverUrl,
          categoryName: usahaCategories.name,
        })
        .from(usahas)
        .leftJoin(usahaCategories, eq(usahaCategories.id, usahas.categoryId))
        .where(
          and(
            inArray(usahas.slug, usahaSlugs),
            eq(usahas.publishStatus, "published"),
            isNull(usahas.deletedAt),
          ),
        );
      for (const row of rows) {
        usahaFound.set(row.slug, {
          kind: "usaha",
          slug: row.slug,
          name: row.name,
          category: row.categoryName ?? null,
          type: null,
          coverUrl: row.coverUrl ?? null,
        });
      }
    }
    if (placeSlugs.length > 0) {
      const rows = await this.db
        .select({
          id: places.id,
          slug: places.slug,
          name: places.name,
          category: places.category,
          type: places.type,
        })
        .from(places)
        .where(
          and(
            inArray(places.slug, placeSlugs),
            eq(places.status, "published"),
            isNull(places.deletedAt),
          ),
        );
      const covers = await loadImagesForPlaces(
        this.db,
        rows.map((r) => r.id),
        true,
      );
      for (const row of rows) {
        const cover = covers.get(row.id)?.[0];
        found.set(row.slug, {
          kind: "place",
          slug: row.slug,
          name: row.name,
          category: row.category,
          type: row.type ?? null,
          coverUrl: cover?.url ?? null,
        });
      }
    }
    const cards: PlaceRelatedCard[] = [];
    for (const item of related) {
      if (item.kind === "usaha") {
        const usaha = usahaFound.get(item.slug);
        cards.push(
          usaha ?? {
            kind: "usaha",
            slug: item.slug,
            name: null,
            category: null,
            type: null,
            coverUrl: null,
          },
        );
        continue;
      }
      const card = found.get(item.slug);
      if (card) cards.push(card);
    }
    return cards;
  }

  /**
   * Catat 1 view untuk 1 pembaca. SATU query: INSERT..SELECT langsung dari
   * places (hemat subrequest) supaya slug tidak valid / draft = 0 row
   * terubah.
   *
   * Dedupe di server: PK (place_id, day, viewer_key) + ON CONFLICT DO
   * NOTHING, jadi 1 pembaca = 1 baris per hari walau refresh berkali-kali.
   * Identitas pembaca (lihat place-views.schema.ts): user login > device id
   * > IP. Tanpa identifier = satu baris bersama (semua anon tanpa device id
   * dihitung sebagai 1 - lebih baik daripada membakar row write).
   */
  async recordView(slug: string, viewerKey: string): Promise<void> {
    const result = await this.db.run(sql`
      INSERT INTO place_views (place_id, day, viewer_key, count)
      SELECT id, ${searchDayWib(new Date())}, ${viewerKey}, 1
      FROM places
      WHERE slug = ${slug} AND status = 'published' AND deleted_at IS NULL
      ON CONFLICT (place_id, day, viewer_key) DO NOTHING
    `);
    void result;
  }

  async viewTotals(days: number | null): Promise<Map<string, number>> {
    const conds = days != null ? [gte(placeViews.day, dayOffset(days))] : [];
    const rows = await this.db
      .select({
        placeId: placeViews.placeId,
        // 1 baris = 1 pembaca unik, jadi jumlah = jumlah baris.
        total: sql<number>`count(*)`.mapWith(Number),
      })
      .from(placeViews)
      .where(conds.length > 0 ? and(...conds) : undefined)
      .groupBy(placeViews.placeId);
    return new Map(rows.map((r) => [r.placeId, r.total]));
  }

  async viewReport(days: number): Promise<PlaceViewReport> {
    const from = dayOffset(days);
    // Satu query per-place (JOIN nama/kategori), satu query tren - total 2.
    const perPlaceRows = await this.db
      .select({
        placeId: placeViews.placeId,
        name: places.name,
        slug: places.slug,
        category: places.category,
        views: sql<number>`count(*)`.mapWith(Number),
        lastViewed: sql<string>`max(${placeViews.day})`,
      })
      .from(placeViews)
      .innerJoin(places, eq(places.id, placeViews.placeId))
      .where(
        and(
          gte(placeViews.day, from),
          eq(places.status, "published"),
          isNull(places.deletedAt),
        ),
      )
      .groupBy(placeViews.placeId)
      .orderBy(sql`count(*) desc`);
    const trendRows = await this.db
      .select({
        day: placeViews.day,
        total: sql<number>`count(*)`.mapWith(Number),
      })
      .from(placeViews)
      .where(gte(placeViews.day, from))
      .groupBy(placeViews.day)
      .orderBy(placeViews.day);
    return {
      trend: trendRows.map((r) => ({ day: r.day, total: r.total })),
      items: perPlaceRows.map((r) => ({
        placeId: r.placeId,
        name: r.name,
        slug: r.slug,
        category: r.category,
        views: r.views,
        lastViewed: r.lastViewed ?? null,
      })),
    };
  }

  // ---------------------------------------------------------------- komentar

  async createComment(input: NewPlaceCommentInput): Promise<PlaceComment> {
    const [row] = await this.db
      .insert(placeComments)
      .values({
        placeId: input.placeId,
        parentId: input.parentId ?? null,
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal,
        stickerId: input.stickerId ?? null,
        ...entityCommentImageInsertValues(input.image),
        ...entityCommentAudioInsertValues(input.audio),
        createdAt: new Date(),
      })
      .returning();
    if (!row) throw new Error("gagal menyimpan komentar wisata");
    const comment = await this.findCommentById(row.id);
    if (!comment) throw new Error("komentar wisata tidak ditemukan setelah dibuat");
    return comment;
  }

  async findCommentById(id: string): Promise<PlaceComment | null> {
    const [row] = await this.db
      .select({
        c: placeComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: sql<boolean>`EXISTS (
          SELECT 1 FROM ${placeCommentRevisions}
          WHERE ${placeCommentRevisions.commentId} = ${placeComments.id}
        )`,
      })
      .from(placeComments)
      .leftJoin(users, eq(users.id, placeComments.userId))
      .where(eq(placeComments.id, id))
      .limit(1);
    if (!row) return null;
    return toPlaceComment(row.c, {
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
      authorDeletedAt: row.authorDeletedAt,
      isEdited: Boolean(row.isEdited),
    });
  }

  async listComments(
    placeId: string,
    filter: PlaceCommentListFilter,
  ): Promise<CursorPage<PlaceComment>> {
    const limit = filter.limit;
    const conditions = [eq(placeComments.placeId, placeId), isNull(placeComments.parentId)];
    if (filter.status) conditions.push(eq(placeComments.status, filter.status));
    if (filter.cursor) conditions.push(lt(placeComments.id, filter.cursor));
    const blockFilter = authorNotBlockedByViewer(filter.viewerId, placeComments.userId);
    if (blockFilter) conditions.push(blockFilter);

    const rows = await this.db
      .select({
        c: placeComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: sql<boolean>`EXISTS (
          SELECT 1 FROM ${placeCommentRevisions}
          WHERE ${placeCommentRevisions.commentId} = ${placeComments.id}
        )`,
      })
      .from(placeComments)
      .leftJoin(users, eq(users.id, placeComments.userId))
      .where(and(...conditions))
      .orderBy(desc(placeComments.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const tops = page.map((row) =>
      toPlaceComment(row.c, {
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
        authorDeletedAt: row.authorDeletedAt,
        isEdited: Boolean(row.isEdited),
      }),
    );
    const topIds = tops.map((t) => t.id);
    let replies: PlaceComment[] = [];
    if (topIds.length > 0) {
      const replyConds = [inArray(placeComments.parentId, topIds)];
      if (filter.status) replyConds.push(eq(placeComments.status, filter.status));
      const replyBlock = authorNotBlockedByViewer(filter.viewerId, placeComments.userId);
      if (replyBlock) replyConds.push(replyBlock);
      const replyRows = await this.db
        .select({
          c: placeComments,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          authorDeletedAt: users.deletedAt,
          userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
          isEdited: sql<boolean>`EXISTS (
            SELECT 1 FROM ${ placeCommentRevisions }
            WHERE ${ placeCommentRevisions.commentId } = ${ placeComments.id }
          )`,
        })
        .from(placeComments)
        .leftJoin(users, eq(users.id, placeComments.userId))
        .where(and(...replyConds))
        .orderBy(placeComments.createdAt, placeComments.id);
      replies = replyRows.map((row) =>
        toPlaceComment(row.c, {
          username: row.username,
          displayName: row.displayName,
          avatarUrl: row.avatarUrl,
          userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
          authorDeletedAt: row.authorDeletedAt,
          isEdited: Boolean(row.isEdited),
        }),
      );
    }
    return {
      items: attachCommentRepliesTwoLevel(tops, replies),
      nextCursor: hasMore ? (page[page.length - 1]?.c.id ?? null) : null,
      hasMore,
    };
  }

  async updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<PlaceComment | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ body: placeComments.body })
        .from(placeComments)
        .where(eq(placeComments.id, input.commentId))
        .limit(1);
      if (!current) return null;

      await tx.insert(placeCommentRevisions).values({
        commentId: input.commentId,
        editorId: input.editorId,
        body: current.body,
        createdAt: now,
      });
      const revisions = await tx
        .select({ id: placeCommentRevisions.id })
        .from(placeCommentRevisions)
        .where(eq(placeCommentRevisions.commentId, input.commentId))
        .orderBy(desc(placeCommentRevisions.createdAt));
      const excess = revisions.slice(COMMENT_REVISION_CAP);
      if (excess.length > 0) {
        await tx
          .delete(placeCommentRevisions)
          .where(inArray(placeCommentRevisions.id, excess.map((r) => r.id)));
      }

      const [row] = await tx
        .update(placeComments)
        .set({ body: input.body, updatedAt: now })
        .where(
          and(
            eq(placeComments.id, input.commentId),
            eq(placeComments.status, "published"),
            eq(placeComments.userId, input.editorId),
          ),
        )
        .returning({ id: placeComments.id });
      return row?.id ?? null;
    });
    if (!updated) return null;
    return this.findCommentById(updated);
  }

  async markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(placeComments)
      .set({ status: "deleted_by_author", deletedAt: new Date() })
      .where(
        and(
          eq(placeComments.id, id),
          eq(placeComments.userId, actorId),
          eq(placeComments.status, "published"),
        ),
      )
      .returning({ id: placeComments.id });
    return Boolean(row);
  }

  async takedownComment(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(placeComments)
      .set({ status: "taken_down", reviewedBy: actorId, reviewedAt: new Date() })
      .where(and(eq(placeComments.id, id), eq(placeComments.status, "published")))
      .returning({ id: placeComments.id });
    return Boolean(row);
  }

  async listCommentRevisions(
    commentId: string,
  ): Promise<Array<{ editorId: string; body: string; createdAt: Date }>> {
    const rows = await this.db
      .select({
        editorId: placeCommentRevisions.editorId,
        body: placeCommentRevisions.body,
        createdAt: placeCommentRevisions.createdAt,
      })
      .from(placeCommentRevisions)
      .where(eq(placeCommentRevisions.commentId, commentId))
      .orderBy(desc(placeCommentRevisions.createdAt), desc(placeCommentRevisions.id));
    return rows;
  }

  async placeTargetExists(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: places.id })
      .from(places)
      .where(
        and(eq(places.id, id), eq(places.status, "published"), isNull(places.deletedAt)),
      )
      .limit(1);
    return Boolean(row);
  }
}

/** 'YYYY-MM-DD' WIB dari `days` hari lalu (batas bawah periode, inklusif). */
function dayOffset(days: number): string {
  return searchDayWib(new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000));
}
