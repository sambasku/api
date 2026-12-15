/**
 * Seed/upsert regions dari data/regions.json ke Turso.
 *
 * Usage (dari api/):
 *   DATABASE_URL=... DATABASE_AUTH_TOKEN=... pnpm tsx src/scripts/seed-regions.ts [path/ke/regions.json]
 *
 * Idempotent: upsert by id.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/shared/database/drizzle/client';
import { regions } from '@/shared/database/drizzle/schema/regions.schema';
import { regionSeedId } from '@/shared/utils/region-seed-id';

config({ quiet: true });

type SeedRegion = {
  id: string;
  name: string;
  type: 'kecamatan' | 'desa';
  parentId?: string;
  code?: string;
  adm1Code?: string;
  adm2Code?: string;
  adm3Code?: string;
  adm4Code?: string;
  wikipediaUrl?: string;
  lat?: number;
  lng?: number;
};

const pathArg = process.argv[2] ?? resolve(process.cwd(), '../data/regions.json');
const raw = JSON.parse(readFileSync(pathArg, 'utf8')) as { regions: SeedRegion[] };
const list = raw.regions ?? [];
if (list.length === 0) {
  console.error('Tidak ada regions di', pathArg);
  process.exit(1);
}

let ok = 0;
let skip = 0;

for (const r of list) {
  if (r.type !== 'kecamatan' && r.type !== 'desa') {
    console.warn('SKIP type:', r.id, r.type);
    skip++;
    continue;
  }
  if (r.type === 'desa' && !r.parentId) {
    console.warn('SKIP desa tanpa parent:', r.id);
    skip++;
    continue;
  }
  const id = regionSeedId(r.id);
  const values = {
    id,
    slug: r.id,
    name: r.name,
    type: r.type,
    parentId: r.type === 'desa' && r.parentId ? regionSeedId(r.parentId) : null,
    code: r.code ?? null,
    adm1Code: r.adm1Code ?? null,
    adm2Code: r.adm2Code ?? null,
    adm3Code: r.adm3Code ?? null,
    adm4Code: r.adm4Code ?? null,
    wikipediaUrl: r.wikipediaUrl ?? null,
    lat: r.lat ?? null,
    lng: r.lng ?? null,
    status: 'published' as const,
    sortOrder: 0,
    updatedAt: new Date(),
  };

  const [existing] = await db.select({ id: regions.id }).from(regions).where(eq(regions.id, id)).limit(1);
  if (existing) {
    await db
      .update(regions)
      .set({
        slug: values.slug,
        name: values.name,
        type: values.type,
        parentId: values.parentId,
        code: values.code,
        adm1Code: values.adm1Code,
        adm2Code: values.adm2Code,
        adm3Code: values.adm3Code,
        adm4Code: values.adm4Code,
        wikipediaUrl: values.wikipediaUrl,
        lat: values.lat,
        lng: values.lng,
        status: values.status,
        updatedAt: values.updatedAt,
        deletedAt: null,
      })
      .where(eq(regions.id, id));
  } else {
    await db.insert(regions).values({
      ...values,
      createdAt: new Date(),
    });
  }
  ok++;
}

console.log(`OK upsert ${ok}, skip ${skip}, total seed ${list.length}`);
await closeDb();
