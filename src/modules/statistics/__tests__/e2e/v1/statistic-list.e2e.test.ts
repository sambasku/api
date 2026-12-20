import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Statistic list publik: cari + keyset (mobile#506)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;

  const list = async (qs = '') => {
    const res = await app.request(`/api/v1/statistics${qs}`);
    expect(res.status).toBe(200);
    return (await res.json()).data as {
      items: { slug: string }[];
      next_cursor: string | null;
    };
  };

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    app = (await import('@/app')).app;

    await db.insert(schema.dataProviders).values([
      { id: '01E2STATLISTPROVIDER01', name: 'Open Data Sambas', url: 'https://a.example.com' },
      { id: '01E2STATLISTPROVIDER02', name: 'BPS Kabupaten', url: 'https://b.example.com' },
    ]);
    const ast = (entity?: 'kabupaten' | 'kecamatan' | 'desa') =>
      entity
        ? JSON.stringify({ join: { local: { entity, field: 'name' } } })
        : '{}';
    const base = {
      chartType: 'line' as const,
      sourceAdapter: 'opendata_sambas_json',
      sourceUrl: 'https://example.com/data.json',
    };
    // created_at turun: s1 terbaru, s4 terlama. s5 disabled.
    const at = (n: number) => new Date(1_700_000_000_000 + n * 1000);
    await db.insert(schema.dataStatistics).values([
      { ...base, astJson: ast(), id: '01E2STATLIST000000000S1', slug: 's1', enabled: 1, providerId: '01E2STATLISTPROVIDER01', metadataTitle: 'Penduduk menurut agama', titleTemplate: 'Agama {name}', createdAt: at(4) },
      { ...base, astJson: ast('kabupaten'), id: '01E2STATLIST000000000S2', slug: 's2', enabled: 1, providerId: '01E2STATLISTPROVIDER01', metadataTitle: 'Penduduk menurut jenis kelamin', titleTemplate: 'Gender {name}', createdAt: at(3) },
      { ...base, astJson: ast('kecamatan'), id: '01E2STATLIST000000000S3', slug: 's3', enabled: 1, providerId: '01E2STATLISTPROVIDER02', metadataTitle: 'Luas wilayah 100%', titleTemplate: 'Luas {name}', createdAt: at(2) },
      { ...base, astJson: ast('desa'), id: '01E2STATLIST000000000S4', slug: 's4', enabled: 1, providerId: '01E2STATLISTPROVIDER02', metadataTitle: 'Jumlah sekolah', titleTemplate: 'Sekolah {name}', createdAt: at(1) },
      { ...base, astJson: ast('kabupaten'), id: '01E2STATLIST000000000S6', slug: 's6', enabled: 1, providerId: '01E2STATLISTPROVIDER02', metadataTitle: 'Luas Sambas', titleTemplate: 'Luas Sambas {name}', createdAt: at(0) },
      { ...base, astJson: ast(), id: '01E2STATLIST000000000S5', slug: 's5', enabled: 0, providerId: '01E2STATLISTPROVIDER01', metadataTitle: 'Penduduk mati', titleTemplate: 'Mati {name}', createdAt: at(5) },
    ]);
  });

  it('tanpa param: semua enabled, urut terbaru, tanpa cursor', async () => {
    const d = await list();
    expect(d.items.map((i) => i.slug)).toEqual(['s1', 's2', 's3', 's4', 's6']);
    expect(d.next_cursor).toBeNull();
  });

  it('keyset: halaman 1 + before = tanpa overlap, cursor null di akhir', async () => {
    const p1 = await list('?limit=3');
    expect(p1.items.map((i) => i.slug)).toEqual(['s1', 's2', 's3']);
    expect(p1.next_cursor).toBe('0.1700000002000.01E2STATLIST000000000S3');
    const p2 = await list(`?limit=3&before=${p1.next_cursor}`);
    expect(p2.items.map((i) => i.slug)).toEqual(['s4', 's6']);
    expect(p2.next_cursor).toBeNull();
  });

  it('cursor tak dikenal = halaman kosong', async () => {
    const d = await list('?before=tidak-ada');
    expect(d.items).toEqual([]);
    expect(d.next_cursor).toBeNull();
  });

  it('q cari di judul, template, dan nama provider (case-insensitive)', async () => {
    expect((await list('?q=JENIS')).items.map((i) => i.slug)).toEqual(['s2']);
    expect((await list('?q=sekolah')).items.map((i) => i.slug)).toEqual(['s4']);
    expect((await list('?q=bps')).items.map((i) => i.slug)).toEqual(['s3', 's4', 's6']);
  });

  it('placeholder {name} tidak ikut dicari', async () => {
    expect((await list('?q=name')).items).toEqual([]);
    expect((await list('?q=%7B')).items).toEqual([]);
  });

  it('relevansi: cocok di judul didahulukan dari cocok hanya di provider, lintas halaman', async () => {
    // "sambas": s6 di judul (rank 0, terlama); s1/s2 hanya via provider (rank 1).
    const all = await list('?q=sambas');
    expect(all.items.map((i) => i.slug)).toEqual(['s6', 's1', 's2']);
    const p1 = await list('?q=sambas&limit=1');
    expect(p1.items.map((i) => i.slug)).toEqual(['s6']);
    const p2 = await list(`?q=sambas&limit=1&before=${p1.next_cursor}`);
    expect(p2.items.map((i) => i.slug)).toEqual(['s1']);
    const p3 = await list(`?q=sambas&limit=1&before=${p2.next_cursor}`);
    expect(p3.items.map((i) => i.slug)).toEqual(['s2']);
    expect(p3.next_cursor).toBeNull();
  });

  it('q tidak membocorkan statistik disabled', async () => {
    expect((await list('?q=mati')).items).toEqual([]);
  });

  it('wildcard % dan _ dibaca literal', async () => {
    expect((await list('?q=100%25')).items.map((i) => i.slug)).toEqual(['s3']);
    expect((await list('?q=%25')).items.map((i) => i.slug)).toEqual(['s3']);
    expect((await list('?q=_')).items).toEqual([]);
  });

  it('geo_scope: filter join.local.entity (legacy null = kecamatan)', async () => {
    expect((await list('?geo_scope=kabupaten')).items.map((i) => i.slug)).toEqual([
      's2',
      's6',
    ]);
    expect((await list('?geo_scope=kecamatan')).items.map((i) => i.slug)).toEqual([
      's1',
      's3',
    ]);
    expect((await list('?geo_scope=desa')).items.map((i) => i.slug)).toEqual(['s4']);
  });

  it('q + before jalan bersama', async () => {
    const p1 = await list('?q=penduduk&limit=1');
    expect(p1.items.map((i) => i.slug)).toEqual(['s1']);
    const p2 = await list(`?q=penduduk&limit=1&before=${p1.next_cursor}`);
    expect(p2.items.map((i) => i.slug)).toEqual(['s2']);
    expect(p2.next_cursor).toBeNull();
  });
});
