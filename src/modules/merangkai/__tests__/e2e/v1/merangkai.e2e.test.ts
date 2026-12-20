import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const LANG = ulid26('01MERANGKAILANGSMB');
const DEVICE = 'merangkai-e2e-device-01';
const SUBMIT_A = ulid26('01MERANGKAISUBMITA1');
const SUBMIT_B = ulid26('01MERANGKAISUBMITB1');

const WORD_IDS = Array.from({ length: 30 }, (_, i) =>
  ulid26(`01MERANGKAIWORD${String(i).padStart(2, '0')}`),
);
const LEMMAS = [
  'KATA',
  'AIR',
  'MAKAN',
  'JALAN',
  'BUDI',
  'ASAM',
  'IKAN',
  'RUM',
  'SAM',
  'BAS',
  'LAM',
  'RAN',
  'TAS',
  'SAP',
  'BAP',
  'KAL',
  'MAL',
  'BAR',
  'TAR',
  'MAR',
  'KAR',
  'SUR',
  'BUR',
  'JUR',
  'PAN',
  'WAN',
  'GAN',
  'TAN',
  'MAN',
  'BAN',
];

describe.skipIf(!hasTestDb)('Merangkai use cases e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let uc: any;

  beforeAll(async () => {
    const { getTestDb, getTestClient } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const { languages, words } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { MerangkaiRepositoryImpl } = await import(
      '@/modules/merangkai/infrastructure/merangkai.repository.impl'
    );
    const { MerangkaiUseCases, testRng } = await import(
      '@/modules/merangkai/application/merangkai.use-cases'
    );

    await getTestClient().executeMultiple(`
      CREATE TABLE IF NOT EXISTS merangkai_sessions (
        id text PRIMARY KEY NOT NULL,
        viewer_key text NOT NULL,
        mode text NOT NULL,
        status text NOT NULL DEFAULT 'in_progress',
        board_json text NOT NULL,
        found_json text NOT NULL DEFAULT '[]',
        private_state_json text NOT NULL,
        target_count integer,
        ends_at integer,
        combo_streak integer NOT NULL DEFAULT 0,
        last_word_at integer,
        expires_at integer NOT NULL,
        created_at integer NOT NULL,
        updated_at integer NOT NULL
      );
      CREATE TABLE IF NOT EXISTS merangkai_submits (
        submit_id text PRIMARY KEY NOT NULL,
        session_id text NOT NULL,
        response_json text NOT NULL,
        created_at integer NOT NULL
      );
      CREATE TABLE IF NOT EXISTS merangkai_dict_misses (
        id text PRIMARY KEY NOT NULL,
        normalized_lemma text NOT NULL,
        hit_count integer NOT NULL DEFAULT 1,
        has_pending_contribution integer NOT NULL DEFAULT 0,
        pending_contribution_id text,
        sample_session_id text,
        first_seen_at integer NOT NULL,
        last_seen_at integer NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS merangkai_dict_misses_lemma_uidx
        ON merangkai_dict_misses (normalized_lemma);
    `);

    const db = getTestDb();
    await truncateAll(db);
    await db.insert(languages).values([
      { id: LANG, code: 'smb', name: 'Sambas' },
    ]);
    await db.insert(words).values(
      WORD_IDS.map((id, i) => ({
        id,
        languageId: LANG,
        lemma: LEMMAS[i]!,
        status: 'published' as const,
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word' as const,
        lemmaAllowsComma: false,
      })),
    );

    uc = new MerangkaiUseCases(new MerangkaiRepositoryImpl(db), 'e2e-daily-secret');
    (uc as { _rng?: () => number })._rng = testRng(99);
  });

  it('start response has grid only anti-clue fields', async () => {
    const { MerangkaiUseCases, testRng } = await import(
      '@/modules/merangkai/application/merangkai.use-cases'
    );
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { MerangkaiRepositoryImpl } = await import(
      '@/modules/merangkai/infrastructure/merangkai.repository.impl'
    );
    const localUc = new MerangkaiUseCases(
      new MerangkaiRepositoryImpl(getTestDb()),
      'e2e-daily-secret',
    );
    const data = await localUc.startSession({
      mode: 'free',
      viewerKey: `d:${DEVICE}`,
      rng: testRng(7),
    });
    expect(data.grid).toHaveLength(36);
    expect(data).not.toHaveProperty('seeds');
    expect(data).not.toHaveProperty('reserveQueue');
    expect(data).not.toHaveProperty('paths');
  });

  it('submit_id idempotent', async () => {
    const { MerangkaiUseCases, testRng } = await import(
      '@/modules/merangkai/application/merangkai.use-cases'
    );
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { MerangkaiRepositoryImpl } = await import(
      '@/modules/merangkai/infrastructure/merangkai.repository.impl'
    );
    const localUc = new MerangkaiUseCases(
      new MerangkaiRepositoryImpl(getTestDb()),
      'e2e-daily-secret',
    );
    const start = await localUc.startSession({
      mode: 'free',
      viewerKey: `d:${DEVICE}-idem`,
      rng: testRng(11),
    });
    const cells = [{ r: 0, c: 0 }];
    const first = await localUc.submitWord({
      sessionId: start.session_id,
      viewerKey: `d:${DEVICE}-idem`,
      submitId: SUBMIT_A,
      cells,
      rng: testRng(11),
    });
    const second = await localUc.submitWord({
      sessionId: start.session_id,
      viewerKey: `d:${DEVICE}-idem`,
      submitId: SUBMIT_A,
      cells,
      rng: testRng(11),
    });
    expect(second).toEqual(first);
  });

  it('NOT_IN_DICT does not include forbidden keys', async () => {
    const { MerangkaiUseCases, testRng } = await import(
      '@/modules/merangkai/application/merangkai.use-cases'
    );
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { MerangkaiRepositoryImpl } = await import(
      '@/modules/merangkai/infrastructure/merangkai.repository.impl'
    );
    const localUc = new MerangkaiUseCases(
      new MerangkaiRepositoryImpl(getTestDb()),
      'e2e-daily-secret',
    );
    const start = await localUc.startSession({
      mode: 'free',
      viewerKey: `d:${DEVICE}-miss`,
      rng: testRng(13),
    });
    const res = await localUc.submitWord({
      sessionId: start.session_id,
      viewerKey: `d:${DEVICE}-miss`,
      submitId: SUBMIT_B,
      cells: [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 1, c: 0 },
      ],
      rng: testRng(13),
    });
    if (res.ok === false && res.code === 'NOT_IN_DICT') {
      expect(res).not.toHaveProperty('solutions');
    } else {
      expect(res.ok).toBe(true);
    }
  });
});