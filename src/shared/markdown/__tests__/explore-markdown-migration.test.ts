import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { describe, expect, it } from 'vitest';
import { createPlaceBodySchema } from '@/modules/place/presentation/v1/validators/place.validator';
import { createCuisineBodySchema } from '@/modules/culinary/presentation/v1/validators/culinary.validator';
import { submitNewCuisineBodySchema } from '@/modules/culinary-contribution/presentation/v1/validators/culinary-contribution.validator';
import { createUsahaBodySchema } from '@/modules/usaha/presentation/v1/validators/usaha.validator';
import { createEventBodySchema } from '@/modules/event/presentation/v1/validators/event.validator';
import { layananFieldsSchema } from '@/modules/layanan/presentation/v1/layanan.validator';
import { karyaFieldsSchema } from '@/modules/karya/presentation/v1/validators/karya.validator';
import { submitCommunityProposalSchema } from '@/modules/community/presentation/v1/community.validator';
import {
  CUISINE_INGREDIENTS_MD_MAX,
  EXPLORE_MARKDOWN_MAX,
  assertAllowedMarkdownImages,
  normalizeIngredientsToMarkdown,
} from '../markdown.utils';

describe('0229_explore_markdown migration', () => {
  it('adds layanans.description & cuisines.ingredients_md and backfills ingredients_json', async () => {
    const client = createClient({ url: ':memory:' });
    await client.executeMultiple(`
      CREATE TABLE layanans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT
      );
      CREATE TABLE cuisines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        ingredients_json TEXT
      );
      INSERT INTO cuisines (id, name, ingredients_json) VALUES
        ('c1', 'Pengkang', '["Ketan", "Udang ebi", "  ", "Santan"]'),
        ('c2', 'Bubur Pedas', '[]'),
        ('c3', 'Kue Bingke', NULL),
        ('c4', 'Invalid Json', 'not-json');
      INSERT INTO layanans (id, name, note) VALUES ('l1', 'RSUD', '24 jam');
    `);

    const sql = readFileSync(
      resolve(
        process.cwd(),
        'src/shared/database/drizzle/migrations/0229_explore_markdown.sql',
      ),
      'utf8',
    );
    await client.executeMultiple(sql);

    const cuisinesRows = await client.execute(
      `SELECT id, ingredients_md FROM cuisines ORDER BY id ASC`,
    );
    expect(cuisinesRows.rows).toEqual([
      { id: 'c1', ingredients_md: '- Ketan\n- Udang ebi\n- Santan' },
      { id: 'c2', ingredients_md: null },
      { id: 'c3', ingredients_md: null },
      { id: 'c4', ingredients_md: null },
    ]);

    await client.execute({
      sql: `UPDATE layanans SET description = ? WHERE id = 'l1'`,
      args: ['## Layanan Darurat\nTersedia 24 jam.'],
    });
    const layananRows = await client.execute(
      `SELECT id, note, description FROM layanans WHERE id = 'l1'`,
    );
    expect(layananRows.rows[0]).toEqual({
      id: 'l1',
      note: '24 jam',
      description: '## Layanan Darurat\nTersedia 24 jam.',
    });
  });
});

describe('Explore 7 modules Markdown validators', () => {
  const longMd = '# Judul\n' + 'a'.repeat(12_000);
  const tooLongMd = 'a'.repeat(EXPLORE_MARKDOWN_MAX + 1);

  it('accepts > 8000 chars Markdown up to EXPLORE_MARKDOWN_MAX across all 7 modules', () => {
    expect(
      createPlaceBodySchema.safeParse({
        slug: 'pantai-temajuk',
        name: 'Pantai Temajuk',
        category: 'wisata',
        short_description: longMd,
      }).success,
    ).toBe(true);
    expect(
      createPlaceBodySchema.safeParse({
        slug: 'pantai-temajuk',
        name: 'Pantai Temajuk',
        category: 'wisata',
        short_description: tooLongMd,
      }).success,
    ).toBe(false);

    expect(
      createCuisineBodySchema.safeParse({
        slug: 'pengkang',
        name: 'Pengkang',
        description: longMd,
        ingredients: '- Ketan\n- Udang ebi',
      }).success,
    ).toBe(true);
    expect(
      submitNewCuisineBodySchema.safeParse({
        kind: 'new_cuisine',
        payload: {
          name: 'Pengkang',
          description: longMd,
          ingredients: 'a'.repeat(CUISINE_INGREDIENTS_MD_MAX + 1),
        },
      }).success,
    ).toBe(false);

    expect(
      createUsahaBodySchema.safeParse({
        slug: 'warung-sambas',
        name: 'Warung Sambas',
        description: longMd,
      }).success,
    ).toBe(true);

    expect(
      createEventBodySchema.safeParse({
        slug: 'festival-sambas',
        name: 'Festival Sambas',
        category_id: 'budaya',
        starts_at: '2026-08-17T08:00:00Z',
        description: longMd,
      }).success,
    ).toBe(true);

    expect(
      layananFieldsSchema.safeParse({
        category: 'ambulance',
        name: 'Ambulans RSUD',
        phones: [{ phone: '081234567890' }],
        region_id: 'pemangkat',
        note: '24 jam',
        description: longMd,
      }).success,
    ).toBe(true);

    expect(
      karyaFieldsSchema.safeParse({
        title: 'Lagu Sambas',
        kind: 'music',
        description: longMd,
        credits: [{ role: 'vocal', name_text: 'Penyanyi' }],
      }).success,
    ).toBe(true);

    expect(
      submitCommunityProposalSchema.safeParse({
        name: 'Komunitas Sambas',
        description: longMd,
      }).success,
    ).toBe(true);
  });

  it('normalizes legacy pending ingredients arrays and validates inline image hosts', () => {
    expect(normalizeIngredientsToMarkdown(['Beras', 'Daun kesum'])).toBe(
      '- Beras\n- Daun kesum',
    );
    expect(() =>
      assertAllowedMarkdownImages(
        '![ok](https://ik.imagekit.io/sambasku/a.webp)',
      ),
    ).not.toThrow();
    expect(() =>
      assertAllowedMarkdownImages(
        '![bad](https://evil.example.com/x.png)',
        'description',
      ),
    ).toThrow(/berasal dari luar/);
  });
});
