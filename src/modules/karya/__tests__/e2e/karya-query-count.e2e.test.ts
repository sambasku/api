import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Karya query budget', () => {
  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { karyas, karyaCredits } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    const older = new Date('2026-01-01T00:00:00.000Z');
    const newer = new Date('2026-06-01T00:00:00.000Z');
    await db
      .insert(karyas)
      .values([
        {
          id: '01EVKARYABUDGET00000000001',
          slug: 'budget-karya-1',
          title: 'Lagu Budget 1',
          kind: 'music' as const,
          year: 2021,
          sambasConnectionsJson: JSON.stringify([
            { type: 'theme', note: 'Berbau Sambas' },
          ]),
          accessLinksJson: '[]',
          sourcesJson: '[]',
          relatedJson: '[]',
          publishStatus: 'published' as const,
          musicAlbumTitle: null,
          musicIsCover: false,
          publishedAt: older,
          createdAt: older,
          updatedAt: older,
        },
        {
          id: '01EVKARYABUDGET00000000002',
          slug: 'budget-karya-2',
          title: 'Lagu Budget 2',
          kind: 'music' as const,
          year: 2022,
          sambasConnectionsJson: JSON.stringify([
            { type: 'theme', note: 'Berbau Sambas' },
          ]),
          accessLinksJson: '[]',
          sourcesJson: '[]',
          relatedJson: '[]',
          publishStatus: 'published' as const,
          musicAlbumTitle: null,
          musicIsCover: false,
          publishedAt: newer,
          createdAt: newer,
          updatedAt: newer,
        },
        {
          id: '01EVKARYABUDGET00000000003',
          slug: 'budget-karya-book',
          title: 'Buku Budget',
          kind: 'book' as const,
          year: 2023,
          bookType: 'novel' as const,
          sambasConnectionsJson: JSON.stringify([
            { type: 'theme', note: 'Berbau Sambas' },
          ]),
          accessLinksJson: '[]',
          sourcesJson: '[]',
          relatedJson: '[]',
          publishStatus: 'published' as const,
          musicAlbumTitle: null,
          musicIsCover: false,
          publishedAt: newer,
          createdAt: newer,
          updatedAt: newer,
        },
      ])
      .onConflictDoNothing();
    await db
      .insert(karyaCredits)
      .values([
        ...[1, 2].map((i) => ({
          id: `01EVKARYACREDITBUDGET00000${i}`,
          karyaId: `01EVKARYABUDGET0000000000${i}`,
          role: 'vocal',
          nameText: `Penyanyi ${i}`,
          sortOrder: 0,
          createdAt: i === 2 ? newer : older,
        })),
        {
          id: '01EVKARYACREDITBUDGET000003',
          karyaId: '01EVKARYABUDGET00000000003',
          role: 'author',
          nameText: 'Penulis Budget',
          sortOrder: 0,
          createdAt: newer,
        },
      ])
      .onConflictDoNothing();
  });

  it('daftar publik = maksimal 2 query (list + credits batch) dan terbaru di atas', async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const { KaryaRepositoryImpl } = await import(
      '../../infrastructure/karya.repository.impl'
    );
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    let queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    const repo = new KaryaRepositoryImpl(drizzle(client, { schema }));
    const items = await repo.listPublic({ kind: 'music', q: 'Budget' });
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items[0]?.credits.length).toBeGreaterThanOrEqual(1);
    expect(queryCount).toBeLessThanOrEqual(2);
    const budget = items.filter((row) => row.slug.startsWith('budget-karya-'));
    expect(budget[0]?.slug).toBe('budget-karya-2');
  });

  it('list kind=book + detail slug book ≤3 query dan bookType terisi', async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const { KaryaRepositoryImpl } = await import(
      '../../infrastructure/karya.repository.impl'
    );
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    let queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    const repo = new KaryaRepositoryImpl(drizzle(client, { schema }));
    const items = await repo.listPublic({ kind: 'book', q: 'Budget' });
    expect(items.some((row) => row.slug === 'budget-karya-book')).toBe(true);
    expect(items.find((row) => row.slug === 'budget-karya-book')?.bookType).toBe(
      'novel',
    );
    expect(queryCount).toBeLessThanOrEqual(2);

    queryCount = 0;
    const detail = await repo.findPublishedBySlug('budget-karya-book');
    expect(detail?.kind).toBe('book');
    expect(detail?.bookType).toBe('novel');
    expect(detail?.credits[0]?.role).toBe('author');
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
