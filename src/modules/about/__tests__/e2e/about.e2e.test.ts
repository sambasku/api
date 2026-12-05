import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('About E2E - team / contributors / verifiers / sponsorships', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let adminToken: string;
  const stamp = Date.now();
  // Rate-limiter keyed by x-forwarded-for - IP unik per call mengisolasi
  // bucket (register 5/jam). Tanpa ini suite about kena 429 di mid-test.
  let ipSeq = 0;
  const xff = () => ({ 'x-forwarded-for': `10.42.0.${++ipSeq}` });

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const post = (
    path: string,
    body: unknown,
    token?: string,
    extraHeaders?: Record<string, string>,
  ) =>
    request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(extraHeaders ?? {}),
      },
    });
  const patch = (
    path: string,
    body: unknown,
    token?: string,
    extraHeaders?: Record<string, string>,
  ) =>
    request(path, {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(extraHeaders ?? {}),
      },
    });
  const get = (path: string) => request(path);

  const registerVerified = async (name: string, email: string) => {
    const reg = await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name, email }),
      undefined,
      xff(),
    );
    expect(reg.status).toBe(201);
    const ver = await post(
      '/api/v1/auth/verify-email',
      { email, code: capturedOtpDisplayCode() },
      undefined,
      xff(),
    );
    expect(ver.status).toBe(200);
    const { users } = await import('@/shared/database/drizzle/schema');
    const [row] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    expect(row).toBeTruthy();
    return row!;
  };

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { userRoles, users } = await import('@/shared/database/drizzle/schema');
    db = getTestDb();
    const appModule = await import('@/app');
    app = appModule.app;

    const email = `adm-about${stamp}@test.com`;
    const name = `admabout${stamp}`;
    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name, email }),
      undefined,
      xff(),
    );
    await post(
      '/api/v1/auth/verify-email',
      { email, code: capturedOtpDisplayCode() },
      undefined,
      xff(),
    );
    const [uid] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (uid) {
      await db.insert(userRoles).values({ userId: uid.id, role: 'admin' }).onConflictDoNothing();
    }
    adminToken = (
      await (
        await post(
          '/api/v1/auth/login',
          { email, password: 'Password123' },
          undefined,
          xff(),
        )
      ).json()
    ).data.access_token;
  });

  it('team: is_team true muncul di GET /about/team', async () => {
    const { users } = await import('@/shared/database/drizzle/schema');
    const email = `team${stamp}@test.com`;
    const name = `team${stamp}`;
    const u = await registerVerified(name, email);
    await db
      .update(users)
      .set({ isTeam: true, teamAs: 'maintainer', teamNote: 'tester' })
      .where(eq(users.id, u.id));

    const res = await get('/api/v1/about/team');
    expect(res.status).toBe(200);
    const body = await res.json();
    const found = body.data.items.find((i: { username: string }) => i.username === u.username);
    expect(found).toMatchObject({
      username: u.username,
      team_as: 'maintainer',
      team_note: 'tester',
    });
  });

  it('team: team_full_name jadi nama utama jika terisi, fallback display_name jika kosong', async () => {
    const email = `teamfn${stamp}@test.com`;
    const name = `teamfn${stamp}`;
    const u = await registerVerified(name, email);

    const setRes = await patch(
      `/api/v1/admin/users/${u.id}/team`,
      {
        is_team: true,
        team_full_name: 'Nama Lengkap Asli',
        team_as: 'developer',
      },
      adminToken,
    );
    expect(setRes.status).toBe(200);
    const setBody = await setRes.json();
    expect(setBody.data.team_full_name).toBe('Nama Lengkap Asli');

    const res1 = await get('/api/v1/about/team');
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    const found1 = body1.data.items.find(
      (i: { username: string }) => i.username === u.username,
    );
    expect(found1).toMatchObject({
      username: u.username,
      display_name: 'Nama Lengkap Asli',
      team_full_name: 'Nama Lengkap Asli',
    });

    // Kosongkan team_full_name -> fallback ke display_name akun
    const clearRes = await patch(
      `/api/v1/admin/users/${u.id}/team`,
      { team_full_name: '' },
      adminToken,
    );
    expect(clearRes.status).toBe(200);
    const clearBody = await clearRes.json();
    expect(clearBody.data.team_full_name).toBeNull();

    const res2 = await get('/api/v1/about/team');
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    const found2 = body2.data.items.find(
      (i: { username: string }) => i.username === u.username,
    );
    expect(found2).toMatchObject({
      username: u.username,
      display_name: name,
      team_full_name: null,
    });
  });

  it('team: urutan team_sort_order ascending, null di belakang', async () => {
    const { users } = await import('@/shared/database/drizzle/schema');
    const stamp2 = Date.now();
    const mk = async (uname: string, sort: number | null) => {
      const email = `${uname}${stamp2}@test.com`;
      const u = await registerVerified(uname, email);
      await db
        .update(users)
        .set({
          isTeam: true,
          teamAs: 'tim',
          teamNote: uname,
          teamSortOrder: sort,
        })
        .where(eq(users.id, u.id));
      return u.username;
    };
    const late = await mk(`teamlater${stamp2}`, null);
    const first = await mk(`teamfirst${stamp2}`, 1);
    const second = await mk(`teamsecond${stamp2}`, 2);

    const res = await get('/api/v1/about/team');
    expect(res.status).toBe(200);
    const items = (await res.json()).data.items as { username: string }[];
    const ours = items
      .map((i) => i.username)
      .filter((u) => [late, first, second].includes(u));
    expect(ours).toEqual([first, second, late]);
  });

  it('verifiers: role reviewer masuk list', async () => {
    const { userRoles } = await import('@/shared/database/drizzle/schema');
    const email = `revabout${stamp}@test.com`;
    const name = `revabout${stamp}`;
    const u = await registerVerified(name, email);
    await db.delete(userRoles).where(eq(userRoles.userId, u.id));
    await db.insert(userRoles).values({ userId: u.id, role: 'reviewer' });

    const res = await get('/api/v1/users/verifiers?limit=50');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.data.has_more).toBe('boolean');
    expect(body.data.items.some((i: { username: string }) => i.username === u.username)).toBe(
      true,
    );
  });

  it('verifiers: user yang sudah is_team tidak muncul di verifiers', async () => {
    const { userRoles, users } = await import('@/shared/database/drizzle/schema');
    const email = `revteam${stamp}@test.com`;
    const name = `revteam${stamp}`;
    const u = await registerVerified(name, email);
    await db.delete(userRoles).where(eq(userRoles.userId, u.id));
    await db.insert(userRoles).values({ userId: u.id, role: 'reviewer' });
    await db
      .update(users)
      .set({ isTeam: true, teamAs: 'verifikator inti' })
      .where(eq(users.id, u.id));

    const teamRes = await get('/api/v1/about/team');
    expect(teamRes.status).toBe(200);
    const teamBody = await teamRes.json();
    expect(
      teamBody.data.items.some((i: { username: string }) => i.username === u.username),
    ).toBe(true);

    const verRes = await get('/api/v1/users/verifiers?limit=50');
    expect(verRes.status).toBe(200);
    const verBody = await verRes.json();
    expect(
      verBody.data.items.some((i: { username: string }) => i.username === u.username),
    ).toBe(false);
  });

  it('contributors: role contributor masuk list', async () => {
    const email = `ctrabout${stamp}@test.com`;
    const name = `ctrabout${stamp}`;
    const u = await registerVerified(name, email);

    const res = await get('/api/v1/users/contributors?limit=100');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.items.some((i: { username: string }) => i.username === u.username)).toBe(
      true,
    );
  });

  it('sponsorship checkbox: check masuk publik, uncheck hilang', async () => {
    const email = `spabout${stamp}@test.com`;
    const name = `spabout${stamp}`;
    const u = await registerVerified(name, email);

    const on = await patch(
      `/api/v1/admin/users/${u.id}/sponsor`,
      { is_sponsor: true },
      adminToken,
    );
    expect(on.status).toBe(200);

    let list = await get('/api/v1/about/sponsorships');
    let body = await list.json();
    expect(
      body.data.items.some((i: { username: string | null }) => i.username === u.username),
    ).toBe(true);

    const off = await patch(
      `/api/v1/admin/users/${u.id}/sponsor`,
      { is_sponsor: false },
      adminToken,
    );
    expect(off.status).toBe(200);

    list = await get('/api/v1/about/sponsorships');
    body = await list.json();
    expect(
      body.data.items.some((i: { username: string | null }) => i.username === u.username),
    ).toBe(false);
  });


  it('sponsorships: tier / usaha / splash + sponsor_tier usaha', async () => {
    const { regions } = await import('@/shared/database/drizzle/schema');
    const kecId = '01SPONSORE2EKEC00000001';
    const desaId = '01SPONSORE2EDESA0000001';
    await db
      .insert(regions)
      .values([
        {
          id: kecId,
          slug: `sponsor-kec-${stamp}`,
          name: 'Sponsor Kec',
          type: 'kecamatan',
          status: 'published',
        },
        {
          id: desaId,
          slug: `sponsor-kec-${stamp}/desa`,
          name: 'Sponsor Desa',
          type: 'desa',
          parentId: kecId,
          status: 'published',
        },
      ])
      .onConflictDoNothing();

    const usahaBody = (slug: string, name: string) => ({
      slug,
      name,
      description: 'Usaha sponsor e2e',
      category_id: 'kuliner',
      kind: 'product',
      region_id: kecId,
      village_id: desaId,
      publish_status: 'published',
      operational_status: 'open',
    });

    const uMustika = await post(
      '/api/v1/admin/usaha',
      usahaBody(`sponsor-mustika-${stamp}`, `Sponsor Mustika ${stamp}`),
      adminToken,
    );
    expect(uMustika.status).toBe(200);
    const mustikaUsaha = (await uMustika.json()).data as { id: string; slug: string };

    const uPerak = await post(
      '/api/v1/admin/usaha',
      usahaBody(`sponsor-perak-${stamp}`, `Sponsor Perak ${stamp}`),
      adminToken,
    );
    expect(uPerak.status).toBe(200);
    const perakUsaha = (await uPerak.json()).data as { id: string; slug: string };

    const today = new Date().toISOString().slice(0, 10);

    // 0) kind=usaha tanpa logo → 400
    const usahaNoLogo = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `Usaha NoLogo ${stamp}`,
        since: today,
        kind: 'usaha',
        tier: 'perak',
      },
      adminToken,
    );
    expect(usahaNoLogo.status).toBe(400);

    // 1) Perorangan tanpa foto + tanpa FK
    const noFk = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `Org NoFK ${stamp}`,
        since: today,
        kind: 'perorangan',
        tier: 'emas',
      },
      adminToken,
    );
    expect(noFk.status).toBe(200);
    const noFkBody = (await noFk.json()) as {
      data: { kind: string; usaha_id: string | null; logo_url: string | null };
    };
    expect(noFkBody.data.kind).toBe('perorangan');
    expect(noFkBody.data.logo_url).toBeNull();

    // 1b) Perorangan kirim usaha_id → dipaksa null
    const peroranganUsaha = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `Perorangan DropUsaha ${stamp}`,
        since: today,
        kind: 'perorangan',
        usaha_id: mustikaUsaha.id,
        logo_url: 'https://cdn.example.com/person.png',
      },
      adminToken,
    );
    expect(peroranganUsaha.status).toBe(200);
    const peroranganUsahaBody = (await peroranganUsaha.json()) as {
      data: { usaha_id: string | null; kind: string };
    };
    expect(peroranganUsahaBody.data.kind).toBe('perorangan');
    expect(peroranganUsahaBody.data.usaha_id).toBeNull();

    // 2) Usaha + Mustika → splash + lencana
    const mustikaSp = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `Usaha Mustika ${stamp}`,
        since: today,
        kind: 'usaha',
        tier: 'mustika',
        usaha_id: mustikaUsaha.id,
        logo_url: 'https://cdn.example.com/mustika.png',
      },
      adminToken,
    );
    expect(mustikaSp.status).toBe(200);

    // 3) Usaha + Perak → lencana, bukan splash
    const perakSp = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `Usaha Perak ${stamp}`,
        since: today,
        kind: 'usaha',
        tier: 'perak',
        usaha_id: perakUsaha.id,
        logo_url: 'https://cdn.example.com/perak.png',
      },
      adminToken,
    );
    expect(perakSp.status).toBe(200);

    // 4) User saja - pakai akun checkbox test (sponsor sudah di-off, unik index longgar)
    const { users } = await import('@/shared/database/drizzle/schema');
    const sponsorEmail = `spabout${stamp}@test.com`;
    const [sponsorUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, sponsorEmail))
      .limit(1);
    expect(sponsorUser).toBeTruthy();
    const userOnly = await post(
      '/api/v1/admin/sponsorships',
      {
        name: `User Only ${stamp}`,
        since: today,
        kind: 'perorangan',
        tier: 'intan',
        user_id: sponsorUser.id,
        logo_url: 'https://cdn.example.com/user.png',
      },
      adminToken,
    );
    expect(userOnly.status).toBe(200);
    const userOnlyBody = (await userOnly.json()) as {
      data: { usaha_id: string | null };
    };
    expect(userOnlyBody.data.usaha_id).toBeNull();

    const splash = await get('/api/v1/about/sponsorships/splash');
    expect(splash.status).toBe(200);
    const splashJson = (await splash.json()) as {
      data: { items: Array<{ name: string; tier: string; usaha_id: string | null; kind: string }> };
    };
    const splashItems = splashJson.data.items;
    expect(splashItems.some((i) => i.name === `Usaha Mustika ${stamp}`)).toBe(true);
    expect(splashItems.some((i) => i.name === `Usaha Perak ${stamp}`)).toBe(false);
    expect(splashItems.some((i) => i.name === `Org NoFK ${stamp}`)).toBe(false);
    expect(splashItems.some((i) => i.name === `User Only ${stamp}`)).toBe(false);
    expect(splashItems.some((i) => i.name === `Perorangan DropUsaha ${stamp}`)).toBe(false);

    const pub = await get('/api/v1/about/sponsorships');
    const pubJson = (await pub.json()) as {
      data: {
        items: Array<{
          name: string;
          kind: string;
          avatar_url: string | null;
          usaha_image_url: string | null;
          logo_url: string | null;
          user_id: string | null;
          usaha_id: string | null;
          username: string | null;
          user_display_name: string | null;
          usaha_slug: string | null;
        }>;
      };
    };
    const pubItems = pubJson.data.items;
    expect(pubItems.some((i) => i.name === `Org NoFK ${stamp}`)).toBe(true);
    expect(pubItems.some((i) => i.name === `User Only ${stamp}`)).toBe(true);
    expect(pubItems.some((i) => i.name === `Usaha Perak ${stamp}`)).toBe(true);

    const userOnlyItem = pubItems.find((i) => i.name === `User Only ${stamp}`);
    expect(userOnlyItem).toBeTruthy();
    expect(userOnlyItem!.user_id).toBe(sponsorUser.id);
    expect(userOnlyItem!.kind).toBe('perorangan');
    expect(userOnlyItem).toHaveProperty('avatar_url');
    expect(userOnlyItem).toHaveProperty('usaha_image_url');
    expect(userOnlyItem).toHaveProperty('user_display_name');
    expect(userOnlyItem!.user_display_name).toBeTruthy();
    expect(userOnlyItem!.username).toBeTruthy();

    const usahaPerakItem = pubItems.find((i) => i.name === `Usaha Perak ${stamp}`);
    expect(usahaPerakItem).toBeTruthy();
    expect(usahaPerakItem!.kind).toBe('usaha');
    expect(usahaPerakItem!.usaha_id).toBe(perakUsaha.id);
    expect(usahaPerakItem).toHaveProperty('usaha_slug');
    expect(usahaPerakItem!.usaha_slug).toBeTruthy();
    expect(usahaPerakItem).toHaveProperty('usaha_image_url');

    const detailMustika = await get(`/api/v1/usaha/${mustikaUsaha.slug}`);
    expect(detailMustika.status).toBe(200);
    const detailMustikaBody = (await detailMustika.json()) as {
      data: { sponsor_tier: string | null };
    };
    expect(detailMustikaBody.data.sponsor_tier).toBe('mustika');

    const detailPerak = await get(`/api/v1/usaha/${perakUsaha.slug}`);
    expect(detailPerak.status).toBe(200);
    const detailPerakBody = (await detailPerak.json()) as {
      data: { sponsor_tier: string | null };
    };
    expect(detailPerakBody.data.sponsor_tier).toBe('perak');

    const list = await get('/api/v1/usaha?limit=100');
    const listJson = (await list.json()) as {
      data: { items: Array<{ slug: string; sponsor_tier: string | null }> };
    };
    const listItems = listJson.data.items;
    expect(
      listItems.find((i) => i.slug === mustikaUsaha.slug)?.sponsor_tier,
    ).toBe('mustika');
    expect(listItems.find((i) => i.slug === perakUsaha.slug)?.sponsor_tier).toBe(
      'perak',
    );
  });

});
