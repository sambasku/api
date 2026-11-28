import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { e2eRegisterBody } from '@/shared/testing/e2e-auth';

// Pastikan .env.test (DB test) dipakai SEBELUM app di-import (Section 10)
const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

// Fixture ULID - selalu 26 karakter (varchar(26))
const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const SMB = ulid26('01U2ELANGSMB');
const IDN = ulid26('01U2ELANGIDN');
const NOMINA = ulid26('01U2EWCNOMINA');
const MAKANAN = ulid26('01U2ECATMAKANAN');

function validWordBody(lemma: string) {
  return {
    language_id: SMB,
    lemma,
    meanings: [
      {
        word_class_id: NOMINA,
        definition: 'Kata untuk di-vote',
        order_index: 1,
        translations: [{ language_id: IDN, translation_text: 'kata vote', translation_type: 'direct' }],
      },
    ],
    word_type: 'word',
    category_ids: [MAKANAN],
    related_words: [],
    status: 'published',
  };
}

describe.skipIf(!hasTestDb)('Vote E2E v1 - toggle + counts + my (08 doc)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  let contributorToken: string;
  let wordId: string;
  let meaningId: string;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });

  const post = (path: string, body: unknown, token?: string) =>
    request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  const get = (path: string, token?: string) =>
    request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { categories, languages, userRoles, users, wordClasses } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);

    await db.insert(languages).values([
      { id: SMB, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(wordClasses).values({ id: NOMINA, code: 'n', name: 'Nomina' });
    await db.insert(categories).values({ id: MAKANAN, name: 'Makanan' });

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    await post('/api/v1/auth/register', e2eRegisterBody({
        name: `adm${stamp}`,
        email: `adm${stamp}@test.com`,
    }));
    await post('/api/v1/auth/register', e2eRegisterBody({
        name: `kon${stamp}`,
        email: `kon${stamp}@test.com`,
    }));
    await db.update(users).set({ emailVerified: true });
    const [__uid_88] = await db.select({ id: users.id }).from(users).where(eq(users.email, `adm${stamp}@test.com`)).limit(1);
    if (__uid_88) await db.insert(userRoles).values({ userId: __uid_88.id, role: 'admin' }).onConflictDoNothing();

    const login = async (email: string) => {
      const res = await post('/api/v1/auth/login', { email, password: 'Password123' });
      return ((await res.json()) as { data: { access_token: string } }).data.access_token;
    };
    adminToken = await login(`adm${stamp}@test.com`);
    contributorToken = await login(`kon${stamp}@test.com`);

    const create = await post('/api/v1/admin/words', validWordBody('kata divote'), adminToken);
    const { data } = await create.json();
    wordId = data.word_id as string;
    const wordDetail = await get(`/api/v1/words/${wordId}`, contributorToken);
    const wordDetailBody = (await wordDetail.json()) as { data: { meanings: { id: string }[] } };
    meaningId = wordDetailBody.data.meanings[0]!.id;
  });

  it('ALUR PENUH (makna): upvote → toggle ulang batal → ganti arah downvote; word remap 52', async () => {
    // 52: client lama (≤ v0.4.0) kirim word → remap ke makna pertama.
    const wordCompat = await post(
      '/api/v1/votes',
      { target_type: 'word', target_id: wordId, value: 1 },
      contributorToken,
    );
    expect(wordCompat.status).toBe(200);
    expect(await wordCompat.json()).toMatchObject({
      success: true,
      data: { target_type: 'meaning', target_id: meaningId, my_vote: 1 },
    });
    // batal vote hasil remap supaya alur makna di bawah mulai bersih
    await post(
      '/api/v1/votes',
      { target_type: 'meaning', target_id: meaningId, value: 1 },
      contributorToken,
    );

    const vote = (value: 1 | -1, token = contributorToken) =>
      post('/api/v1/votes', { target_type: 'meaning', target_id: meaningId, value }, token);

    const on = await vote(1);
    expect(on.status).toBe(200);
    expect(await on.json()).toMatchObject({
      success: true,
      data: { target_type: 'meaning', target_id: meaningId, my_vote: 1, upvotes: 1, downvotes: 0 },
    });

    const off = await vote(1); // searah kedua kali = batal
    expect(await off.json()).toMatchObject({
      data: { my_vote: null, upvotes: 0, downvotes: 0 },
    });

    const down = await vote(-1); // beda arah = replace
    expect(await down.json()).toMatchObject({
      data: { my_vote: -1, upvotes: 0, downvotes: 1 },
    });
  });

  it('counts publik TANPA token → 200 membawa counts target', async () => {
    const res = await get(`/api/v1/votes/counts?targets=meaning:${meaningId}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      data: [{ target_type: 'meaning', target_id: meaningId, upvotes: 0, downvotes: 1 }],
    });
  });

  it('voters publik tanpa token: arah vote, tanpa email, cursor, 400 type, kosong 200', async () => {
    // Contributor sudah downvote dari kasus ALUR. Tambah admin saja =
    // dua baris (limit=1 → has_more). Jangan post ulang value yang sama:
    // toggle searah = batal, baris hilang.
    expect(
      (
        await post(
          '/api/v1/votes',
          { target_type: 'meaning', target_id: meaningId, value: 1 },
          adminToken,
        )
      ).status,
    ).toBe(200);

    const res = await get(`/api/v1/votes/voters?target_type=meaning&target_id=${meaningId}&limit=1`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        id: string;
        username: string | null;
        value: number;
        email?: string;
        voter_email?: string;
      }>;
      meta: { has_more: boolean; next_cursor: string | null; limit: number };
    };
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(1);
    expect(body.data[0]!.value === 1 || body.data[0]!.value === -1).toBe(true);
    expect(body.data[0]).not.toHaveProperty('email');
    expect(body.data[0]).not.toHaveProperty('voter_email');
    expect(body.meta.limit).toBe(1);
    expect(body.meta.has_more).toBe(true);
    expect(body.meta.next_cursor).toBeTruthy();

    const page2 = await get(
      `/api/v1/votes/voters?target_type=meaning&target_id=${meaningId}&limit=1&cursor=${encodeURIComponent(body.meta.next_cursor!)}`,
    );
    expect(page2.status).toBe(200);
    const body2 = (await page2.json()) as { data: Array<{ id: string }> };
    expect(body2.data).toHaveLength(1);
    expect(body2.data[0]!.id).not.toBe(body.data[0]!.id);

    const bad = await get(`/api/v1/votes/voters?target_type=peribahasa&target_id=${meaningId}`);
    expect(bad.status).toBe(400);

    const empty = await get(
      `/api/v1/votes/voters?target_type=meaning&target_id=${ulid26('01EMPTYVOTERS')}`,
    );
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({ success: true, data: [] });
  });

  it('my dengan token → vote user terlihat; TANPA token → 401', async () => {
    const res = await get(`/api/v1/votes/my?targets=meaning:${meaningId}`, contributorToken);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: [{ target_type: 'meaning', target_id: meaningId, value: -1 }],
    });

    expect((await get(`/api/v1/votes/my?targets=meaning:${meaningId}`)).status).toBe(401);
  });

  it('toggle target tidak dikenal → 404 VOTE_TARGET_NOT_FOUND', async () => {
    const res = await post(
      '/api/v1/votes',
      { target_type: 'meaning', target_id: ulid26('01U2EMEANNGACAK'), value: 1 },
      contributorToken,
    );
    expect(res.status).toBe(404);
    expect((await res.json()).error_code).toBe('VOTE_TARGET_NOT_FOUND');
  });

  it('target_type tidak dikenal → 400 VALIDATION_ERROR', async () => {
    const res = await post(
      '/api/v1/votes',
      { target_type: 'peribahasa', target_id: wordId, value: 1 },
      contributorToken,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error_code).toBe('VALIDATION_ERROR');
  });

  it('toggle tanpa token → 401; format targets salah → 400', async () => {
    expect(
      (await post('/api/v1/votes', { target_type: 'meaning', target_id: meaningId, value: 1 })).status,
    ).toBe(401);

    const bad = await get('/api/v1/votes/counts?targets=bogus');
    expect(bad.status).toBe(400);
    expect((await bad.json()).error_code).toBe('VALIDATION_ERROR');
  });

  it('GET /votes/my tanpa targets tetap 400; history milik pemohon saja', async () => {
    expect((await get('/api/v1/votes/my', contributorToken)).status).toBe(400);
    expect((await get('/api/v1/votes/history')).status).toBe(401);

    // Admin mungkin sudah +1 dari kasus voters. Searah = batal; pastikan
    // upvote lewat ganti arah dulu supaya history filter value=1 tetap ada.
    await post('/api/v1/votes', { target_type: 'meaning', target_id: meaningId, value: -1 }, adminToken);
    await post('/api/v1/votes', { target_type: 'meaning', target_id: meaningId, value: 1 }, adminToken);

    const mine = await get('/api/v1/votes/history', contributorToken);
    expect(mine.status).toBe(200);
    const body = (await mine.json()) as {
      data: { value: number; target_type: string; word: { lemma: string } | null }[];
      meta: { has_more: boolean };
    };
    expect(body.data.every((row) => row.value === -1)).toBe(true);
    expect(body.data[0].word?.lemma).toBe('kata divote');
    expect(body.data[0] as Record<string, unknown>).toEqual(
      expect.objectContaining({
        definition: expect.anything(),
        translation: expect.anything(),
      }),
    );
    expect(body.meta.has_more).toBe(false);

    const adminHist = await get('/api/v1/votes/history?value=1&target_type=meaning', adminToken);
    const adminBody = (await adminHist.json()) as { data: { value: number; target_type: string }[] };
    expect(adminBody.data).toEqual([expect.objectContaining({ value: 1, target_type: 'meaning' })]);
  });

  it('history: cursor has_more; word null setelah kata di-soft-delete', async () => {
    const created = await post(
      `/api/v1/words/${wordId}/comments`,
      { body: 'komentar untuk vote history' },
      contributorToken,
    );
    const commentId = ((await created.json()) as { data: { id: string } }).data.id;
    await post('/api/v1/votes', { target_type: 'comment', target_id: commentId, value: 1 }, contributorToken);

    const page1 = await get('/api/v1/votes/history?limit=1', contributorToken);
    const b1 = (await page1.json()) as {
      data: { id: string; target_type: string }[];
      meta: { next_cursor: string | null; has_more: boolean; limit: number };
    };
    expect(b1.meta).toMatchObject({ limit: 1, has_more: true });
    expect(b1.data[0].target_type).toBe('comment');

    const page2 = await get(
      `/api/v1/votes/history?limit=1&cursor=${b1.meta.next_cursor}`,
      contributorToken,
    );
    const b2 = (await page2.json()) as { data: { id: string }[] };
    expect(b2.data[0].id).not.toBe(b1.data[0].id);

    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { words } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await db.update(words).set({ deletedAt: new Date() }).where(eq(words.id, wordId));

    // 0101: vote word pensiun - jalur "word null setelah soft-delete" kini
    // lewat vote makna (kata induk hilang => word null).
    const after = await get('/api/v1/votes/history?target_type=meaning', contributorToken);
    const afterBody = (await after.json()) as { data: { word: null }[] };
    expect(afterBody.data.length).toBeGreaterThan(0);
    expect(afterBody.data.every((row) => row.word === null)).toBe(true);
  });

  it('discussion_reply: vote published → 200; taken_down → 404; detail counts', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { discussionReplies, discussions, userRoles, users } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    const allUsers = await db
      .select({ id: users.id, role: userRoles.role })
      .from(users)
      .leftJoin(userRoles, eq(userRoles.userId, users.id));
    const askerId = allUsers.find((u) => u.role === 'contributor')!.id;
    const adminId = allUsers.find((u) => u.role === 'admin')!.id;
    const discussionId = ulid26('01U2EHELPVOTE');
    const replyOk = ulid26('01U2EREPLYOKv');
    const replyDown = ulid26('01U2EREPLYDNv');

    await db.insert(discussions).values({
      id: discussionId,
      userId: askerId,
      body: 'Bantuan untuk vote e2e',
      images: [],
      status: 'published',
      reviewedBy: adminId,
      reviewedAt: new Date(),
    });
    await db.insert(discussionReplies).values([
      {
        id: replyOk,
        discussionId,
        userId: askerId,
        body: 'Jawaban bagus',
        status: 'published',
      },
      {
        id: replyDown,
        discussionId,
        userId: askerId,
        body: 'Jawaban diturunkan',
        status: 'taken_down',
        reviewedBy: adminId,
        reviewedAt: new Date(),
      },
    ]);

    const voted = await post(
      '/api/v1/votes',
      { target_type: 'discussion_reply', target_id: replyOk, value: 1 },
      contributorToken,
    );
    expect(voted.status).toBe(200);
    expect(await voted.json()).toMatchObject({
      success: true,
      data: {
        target_type: 'discussion_reply',
        target_id: replyOk,
        my_vote: 1,
        upvotes: 1,
        downvotes: 0,
      },
    });

    const bad = await post(
      '/api/v1/votes',
      { target_type: 'discussion_reply', target_id: replyDown, value: 1 },
      contributorToken,
    );
    expect(bad.status).toBe(404);
    expect((await bad.json()).error_code).toBe('VOTE_TARGET_NOT_FOUND');

    const detail = await get(`/api/v1/discussions/${discussionId}`);
    expect(detail.status).toBe(200);
    const body = (await detail.json()) as {
      data: { replies: { id: string; upvotes: number; downvotes: number }[] };
    };
    const ok = body.data.replies.find((r) => r.id === replyOk);
    expect(ok).toMatchObject({ upvotes: 1, downvotes: 0 });
  });

  it('discussion: upvote pertanyaan → 200; downvote → 400; sort popular', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { discussions, userRoles, users } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();

    const allUsers = await db
      .select({ id: users.id, role: userRoles.role })
      .from(users)
      .leftJoin(userRoles, eq(userRoles.userId, users.id));
    const askerId = allUsers.find((u) => u.role === 'contributor')!.id;
    const adminId = allUsers.find((u) => u.role === 'admin')!.id;
    const discussionId = ulid26('01U2EHELPASK');

    await db.insert(discussions).values({
      id: discussionId,
      userId: askerId,
      body: 'Pertanyaan untuk upvote',
      images: [],
      status: 'published',
      reviewedBy: adminId,
      reviewedAt: new Date(),
    });

    const voted = await post(
      '/api/v1/votes',
      { target_type: 'discussion', target_id: discussionId, value: 1 },
      contributorToken,
    );
    expect(voted.status).toBe(200);
    expect(await voted.json()).toMatchObject({
      success: true,
      data: {
        target_type: 'discussion',
        target_id: discussionId,
        my_vote: 1,
        upvotes: 1,
      },
    });

    const down = await post(
      '/api/v1/votes',
      { target_type: 'discussion', target_id: discussionId, value: -1 },
      contributorToken,
    );
    expect(down.status).toBe(400);
    expect((await down.json()).error_code).toBe('VALIDATION_ERROR');

    const detail = await get(`/api/v1/discussions/${discussionId}`);
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      data: { id: discussionId, upvotes: 1 },
    });

    const popular = await get('/api/v1/discussions?sort=popular&limit=5');
    expect(popular.status).toBe(200);
    const popBody = (await popular.json()) as { data: { id: string; upvotes: number }[] };
    expect(popBody.data[0]).toMatchObject({ id: discussionId, upvotes: 1 });
  });

  it('GET /votes/deck: 401 tanpa token; login lihat makna; vote makna → hilang dari deck', async () => {
    expect((await get('/api/v1/votes/deck')).status).toBe(401);

    // Kata baru - fixture `wordId` sudah di-vote di tes sebelumnya.
    const create = await post('/api/v1/admin/words', validWordBody('kata deck'), adminToken);
    expect(create.status).toBe(201);
    const deckWordId = ((await create.json()) as { data: { word_id: string } }).data.word_id;

    // 0101: item deck = makna; cari makna dari kata itu via detail publik.
    const detail = await get(`/api/v1/words/${deckWordId}`, contributorToken);
    expect(detail.status).toBe(200);
    const detailBody = (await detail.json()) as {
      data: { id: string; meanings: { id: string; definition: string }[] };
    };
    const deckMeaningId = detailBody.data.meanings[0]!.id;
    expect(deckMeaningId).toBeTruthy();

    const deck1 = await get('/api/v1/votes/deck?limit=10', contributorToken);
    expect(deck1.status).toBe(200);
    const body1 = (await deck1.json()) as {
      success: boolean;
      data: {
        id: string;
        word_id: string;
        lemma: string;
        sense: string | null;
        word_class: { id: string; code: string; name: string; alias: string | null } | null;
      }[];
      meta: { limit: number; has_more: boolean; next_cursor: string | null };
    };
    expect(body1.success).toBe(true);
    expect(body1.meta.limit).toBe(10);
    expect(body1.data.some((m) => m.id === deckMeaningId)).toBe(true);
    const card = body1.data.find((m) => m.id === deckMeaningId);
    expect(card?.word_id).toBe(deckWordId);
    expect(card?.lemma).toBe('kata deck');
    expect(card?.sense).toBeTruthy();
    // Kelas kata milik makna (bukan kata) ikut wire - chip kartu deck.
    expect(card?.word_class?.id).toBe(NOMINA);
    expect(card?.word_class?.code).toBe('n');

    // 52: vote word di deck (client lama) remap ke makna kartu / makna pertama
    const wordVote = await post(
      '/api/v1/votes',
      { target_type: 'word', target_id: deckWordId, value: 1 },
      contributorToken,
    );
    expect(wordVote.status).toBe(200);
    expect(await wordVote.json()).toMatchObject({
      data: { target_type: 'meaning', target_id: deckMeaningId, my_vote: 1 },
    });

    const deck2 = await get('/api/v1/votes/deck?limit=10', contributorToken);
    expect(deck2.status).toBe(200);
    const body2 = (await deck2.json()) as { data: { id: string }[] };
    expect(body2.data.some((m) => m.id === deckMeaningId)).toBe(false);
  });

  it('POST /votes/skips: makna hilang dari deck user itu, vote count tidak naik, undo mengembalikan', async () => {
    const create = await post('/api/v1/admin/words', validWordBody('kata diskip'), adminToken);
    expect(create.status).toBe(201);
    const skippedWordId = ((await create.json()) as { data: { word_id: string } }).data.word_id;
    const detail = await get(`/api/v1/words/${skippedWordId}`, contributorToken);
    const detailBody = (await detail.json()) as {
      data: { meanings: { id: string }[] };
    };
    const skippedMeaningId = detailBody.data.meanings[0]!.id;

    expect((await post('/api/v1/votes/skips', { meaning_id: skippedMeaningId })).status).toBe(401);

    const missing = await post(
      '/api/v1/votes/skips',
      { meaning_id: ulid26('01TIDAKADA') },
      contributorToken,
    );
    expect(missing.status).toBe(404);

    const skip = await post('/api/v1/votes/skips', { meaning_id: skippedMeaningId }, contributorToken);
    expect(skip.status).toBe(200);
    expect(await skip.json()).toMatchObject({
      success: true,
      data: { meaning_id: skippedMeaningId, skipped: true },
    });
    expect(
      (await post('/api/v1/votes/skips', { meaning_id: skippedMeaningId }, contributorToken)).status,
    ).toBe(200);

    const counts = await get(`/api/v1/votes/counts?targets=meaning:${skippedMeaningId}`);
    expect(await counts.json()).toMatchObject({
      data: [{ target_type: 'meaning', target_id: skippedMeaningId, upvotes: 0, downvotes: 0 }],
    });

    const deck = await get('/api/v1/votes/deck?limit=20', contributorToken);
    const deckBody = (await deck.json()) as { data: { id: string }[] };
    expect(deckBody.data.some((m) => m.id === skippedMeaningId)).toBe(false);

    const stamp = Date.now();
    const email = `lain${stamp}@test.com`;
    await post('/api/v1/auth/register', e2eRegisterBody({ name: `lain${stamp}`, email }));
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { users } = await import('@/shared/database/drizzle/schema');
    await getTestDb().update(users).set({ emailVerified: true }).where(eq(users.email, email));
    const otherLogin = await post('/api/v1/auth/login', { email, password: 'Password123' });
    const otherToken = ((await otherLogin.json()) as { data: { access_token: string } }).data.access_token;
    const otherDeck = await get('/api/v1/votes/deck?limit=20', otherToken);
    const otherBody = (await otherDeck.json()) as { data: { id: string }[] };
    expect(otherBody.data.some((m) => m.id === skippedMeaningId)).toBe(true);

    const undo = await request(`/api/v1/votes/skips/${skippedMeaningId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${contributorToken}` },
    });
    expect(undo.status).toBe(200);
    expect(await undo.json()).toMatchObject({ data: { meaning_id: skippedMeaningId, skipped: false } });

    const deckBack = await get('/api/v1/votes/deck?limit=20', contributorToken);
    const backBody = (await deckBack.json()) as { data: { id: string }[] };
    expect(backBody.data.some((m) => m.id === skippedMeaningId)).toBe(true);
  });

  // 52-api-mobile-v040-vote-compat: payload berbentuk mobile ≤ v0.4.0.
  it('compat v0.4.0: word dual-id, skip word_id, counts word agregat makna', async () => {
    const create = await post('/api/v1/admin/words', validWordBody('kata compat empatnol'), adminToken);
    expect(create.status).toBe(201);
    const compatWordId = ((await create.json()) as { data: { word_id: string } }).data.word_id;
    const detail = await get(`/api/v1/words/${compatWordId}`, contributorToken);
    const compatMeaningId = (
      (await detail.json()) as { data: { meanings: { id: string }[] } }
    ).data.meanings[0]!.id;

    // Dual-id: type word + id = meaning id (deck lama membaca deck.id).
    const dual = await post(
      '/api/v1/votes',
      { target_type: 'word', target_id: compatMeaningId, value: 1 },
      contributorToken,
    );
    expect(dual.status).toBe(200);
    expect(await dual.json()).toMatchObject({
      data: { target_type: 'meaning', target_id: compatMeaningId, my_vote: 1, upvotes: 1 },
    });

    const countsWord = await get(`/api/v1/votes/counts?targets=word:${compatWordId}`);
    expect(countsWord.status).toBe(200);
    expect(await countsWord.json()).toMatchObject({
      data: [{ target_type: 'word', target_id: compatWordId, upvotes: 1, downvotes: 0 }],
    });

    const myWord = await get(`/api/v1/votes/my?targets=word:${compatWordId}`, contributorToken);
    expect(myWord.status).toBe(200);
    expect(await myWord.json()).toMatchObject({
      data: [{ target_type: 'word', target_id: compatWordId, value: 1 }],
    });

    // Unvote supaya skip test bersih
    await post(
      '/api/v1/votes',
      { target_type: 'meaning', target_id: compatMeaningId, value: 1 },
      contributorToken,
    );

    const skipWord = await post(
      '/api/v1/votes/skips',
      { word_id: compatWordId },
      contributorToken,
    );
    expect(skipWord.status).toBe(200);
    expect(await skipWord.json()).toMatchObject({
      data: { meaning_id: compatMeaningId, skipped: true },
    });

    const undoWord = await request(`/api/v1/votes/skips/${compatWordId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${contributorToken}` },
    });
    expect(undoWord.status).toBe(200);
    expect(await undoWord.json()).toMatchObject({
      data: { meaning_id: compatMeaningId, skipped: false },
    });
  });
});
