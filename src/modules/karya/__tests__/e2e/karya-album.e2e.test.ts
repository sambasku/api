import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { albumFromBody, albumKey } from '../../domain/karya';
import type { KaryaFields } from '../../domain/karya';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe('album helpers', () => {
  it('albumFromBody: absen=undefined, kosong=null, rapikan spasi', () => {
    expect(albumFromBody(undefined)).toBeUndefined();
    expect(albumFromBody(null)).toBeNull();
    expect(albumFromBody('   ')).toBeNull();
    expect(albumFromBody('  Album   Sambas ')).toBe('Album Sambas');
  });

  it('albumKey: huruf kecil + spasi rapi', () => {
    expect(albumKey('Album  Sambas ')).toBe(albumKey('album sambas'));
  });
});

describe.skipIf(!hasTestDb)('Karya album update semantics', () => {
  const base: KaryaFields = {
    title: 'Lagu Album E2E',
    year: 2020,
    kind: 'music',
    language: null,
    description: null,
    coverUrl: null,
    sambasConnections: [],
    accessLinks: [],
    credits: [{ role: 'vocal', nameText: 'A', kreatorId: null, sortOrder: 0 }],
    musicReleaseType: null,
    musicAlbumTitle: 'Album Satu',
    musicDurationMs: null,
    musicIsCover: false,
    filmType: null,
    filmRuntimeMin: null,
    bookType: null,
    related: [],
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let repo: any;
  let id: string;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { KaryaRepositoryImpl } = await import(
      '../../infrastructure/karya.repository.impl'
    );
    repo = new KaryaRepositoryImpl(getTestDb());
    const row = await repo.insert({
      ...base,
      slug: `lagu-album-e2e-${Date.now()}`,
      authorId: null,
    });
    id = row.id;
  });

  it('simpan album saat insert', async () => {
    expect((await repo.findById(id)).musicAlbumTitle).toBe('Album Satu');
  });

  it('key album absen saat update = pertahankan', async () => {
    const { musicAlbumTitle: _omit, ...rest } = base;
    await repo.update(id, { ...rest, title: 'Lagu Album E2E 2' });
    expect((await repo.findById(id)).musicAlbumTitle).toBe('Album Satu');
  });

  it('null saat update = hapus', async () => {
    await repo.update(id, { ...base, musicAlbumTitle: null });
    expect((await repo.findById(id)).musicAlbumTitle).toBeNull();
  });

  it('ganti kind ke film = album dikosongkan', async () => {
    await repo.update(id, { ...base, musicAlbumTitle: 'Album Dua' });
    await repo.update(id, {
      ...base,
      kind: 'film',
      musicAlbumTitle: undefined,
      credits: [{ role: 'director', nameText: 'A', kreatorId: null, sortOrder: 0 }],
    });
    expect((await repo.findById(id)).musicAlbumTitle).toBeNull();
  });
});
