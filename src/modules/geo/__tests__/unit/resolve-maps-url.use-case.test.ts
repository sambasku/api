import { describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '@/shared/errors/app-error';
import { ResolveMapsUrlUseCase } from '../../application/resolve-maps-url.use-case';

function redirect(to: string, status = 302): Response {
  return new Response(null, {
    status,
    headers: { Location: to },
  });
}

/** Response follow dengan `url` final (pola browser / undici). */
function followed(to: string): Response {
  const res = new Response('', { status: 200 });
  Object.defineProperty(res, 'url', { value: to });
  return res;
}

describe('ResolveMapsUrlUseCase', () => {
  it('parse langsung tanpa fetch bila URL sudah punya koordinat', async () => {
    const fetchMock = vi.fn();
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute(
      'https://www.google.com/maps/place/Foo/@1.36,109.30,17z',
    );
    expect(result.lat).toBe(1.36);
    expect(result.lng).toBe(109.3);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ikuti short link lalu ambil koordinat (response.url + !3d/@)', async () => {
    const long =
      'https://www.google.com/maps/place/Foo/@1.36,109.30,17z?utm_source=share';
    const fetchMock = vi.fn().mockResolvedValue(followed(long));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute('https://maps.app.goo.gl/abc123');
    expect(result).toEqual({
      lat: 1.36,
      lng: 109.3,
      canonical_url:
        'https://www.google.com/maps/place/Foo/@1.36,109.30,17z',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'follow' });
  });

  it('ambil !3d!4d dari HTML bila URL final hanya place-id', async () => {
    const placeUrl =
      'https://www.google.com/maps/place/Foo/data=!4m2!3m1!1s0xabc:0xdef';
    const html =
      '<html>…!3d1.36!4d109.30… dan kamera @0.1,0.2 diabaikan karena pin terakhir</html>';
    const res = new Response(html, { status: 200 });
    Object.defineProperty(res, 'url', { value: placeUrl });
    const fetchMock = vi.fn().mockResolvedValue(res);
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute('https://maps.app.goo.gl/htmlpin');
    expect(result.lat).toBe(1.36);
    expect(result.lng).toBe(109.3);
  });

  it('MAPS_URL_INVALID untuk host asing', async () => {
    const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn() });
    await expect(uc.execute('https://evil.test/maps?q=1,2')).rejects.toMatchObject(
      {
        errorCode: 'MAPS_URL_INVALID',
      } satisfies Partial<BadRequestError>,
    );
  });

  it('MAPS_URL_NO_COORDS bila redirect tanpa angka dan tanpa nama place', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(followed('https://www.google.com/maps?hl=id'));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    await expect(
      uc.execute('https://maps.app.goo.gl/nocoords'),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_NO_COORDS' });
  });

  it('fallback Plus Code bila share GPS hanya place-id tanpa !3d', async () => {
    // Hop HTTP Google berhenti di sini; URL @/!3d hanya muncul lewat JS browser.
    const placeUrl =
      'https://www.google.com/maps/place/F6HG%2BCFG+Sakura+Mart,+Jl.+Jembatan+Besi,+Sungai+Serabek,+Kec.+Tlk.+Keramat,+Kabupaten+Sambas,+Kalimantan+Barat+79465/data=!4m2!3m1!1s0x31e4c1ae5df10b3b:0x9339a4183049c394!18m1!1e1';
    const fetchMock = vi.fn().mockResolvedValue(followed(placeUrl));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute(
      'https://maps.app.goo.gl/Ri3DDfXQpcGfRUhTA?g_st=ac',
    );
    expect(result.lat).toBeCloseTo(1.4785743, 3);
    expect(result.lng).toBeCloseTo(109.2261941, 3);
    // Tidak perlu Nominatim.
    expect(
      fetchMock.mock.calls.some((c) =>
        String(c[0]).includes('nominatim.openstreetmap.org'),
      ),
    ).toBe(false);
  });

  it('ambil !3d/@ dari Google tbm=map bila share GPS tanpa pin di URL', async () => {
    const placeUrl =
      'https://www.google.com/maps/place/Bank+BRI+ATM+-+TERAS+BRI+MATANG+SURI,+Jl.+Stadion,+Sentebang,+Jawai,+Sambas+Regency,+West+Kalimantan+79454/data=!4m2!3m1!1s0x31e49148f61ea8ff:0xd6a3bc8e7525a8fb';
    const fetchMock = vi.fn(async (input: string | Request | URL) => {
      const href = String(input);
      if (href.includes('maps.app.goo.gl')) return followed(placeUrl);
      if (href.includes('google.com/search') && href.includes('tbm=map')) {
        return new Response(
          // Bentuk respons asli: pin lalu feature id.
          '…null,[null,null,1.3181755,109.0488453],"0x31e49148f61ea8ff:0xd6a3bc8e7525a8fb",…',
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute('https://maps.app.goo.gl/95xe3PPukVkerjw39');
    expect(result.lat).toBeCloseTo(1.3181755);
    expect(result.lng).toBeCloseTo(109.0488453);
  });

  it('fallback Nominatim desa bila POI tanpa !3d dan tanpa Plus Code', async () => {
    const placeUrl =
      'https://www.google.com/maps/place/Bank+BRI+ATM+-+TERAS+BRI+MATANG+SURI,+Jl.+Stadion,+Sentebang,+Jawai,+Sambas+Regency,+West+Kalimantan+79454/data=!4m2!3m1!1s0x31e49148f61ea8ff:0xd6a3bc8e7525a8fb';
    const fetchMock = vi.fn(async (input: string | Request | URL) => {
      const href = String(input);
      if (href.includes('maps.app.goo.gl')) return followed(placeUrl);
      if (href.includes('google.com/search') && href.includes('tbm=map')) {
        return new Response('no coords here', { status: 200 });
      }
      if (href.includes('output=embed')) {
        return new Response('no coords', { status: 200 });
      }
      if (href.includes('nominatim.openstreetmap.org')) {
        const q = new URL(href).searchParams.get('q') ?? '';
        if (q === 'Sentebang Jawai' || q === 'Sentebang') {
          return Response.json([
            {
              lat: '1.3186986',
              lon: '109.0481387',
              display_name: 'Sentebang, Jawai, Sambas',
            },
          ]);
        }
        return Response.json([]);
      }
      return new Response('not found', { status: 404 });
    });
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute('https://maps.app.goo.gl/95xe3PPukVkerjw39');
    expect(result.lat).toBeCloseTo(1.3186986);
    expect(result.lng).toBeCloseTo(109.0481387);
  });

  it('fallback Nominatim bila short link hanya place-id + nama', async () => {
    const placeUrl =
      'https://www.google.com/maps/place/Temajuk,+Kec.+Paloh,+Kabupaten+Sambas,+Kalimantan+Barat/data=!4m2!3m1!1s0x31e5337401887c35:0x50f63442eed2ad98';
    // ponytail: Workers fetch input = string | Request | URL (bukan DOM RequestInfo).
    const fetchMock = vi.fn(async (input: string | Request | URL) => {
      const href = String(input);
      if (href.includes('maps.app.goo.gl')) return followed(placeUrl);
      if (href.includes('nominatim.openstreetmap.org')) {
        const q = new URL(href).searchParams.get('q') ?? '';
        // Nama Google penuh sering 0 hit; kandidat pendek yang kena.
        if (q === 'Temajuk' || q === 'Temajuk Paloh Sambas') {
          return Response.json([
            {
              lat: '1.9967876',
              lon: '109.5950011',
              display_name: 'Temajuk, Paloh, Sambas',
            },
          ]);
        }
        return Response.json([]);
      }
      return new Response('not found', { status: 404 });
    });
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute(
      'https://maps.app.goo.gl/2hSqgKSqKL6eaTNE9?g_st=ac',
    );
    expect(result.lat).toBeCloseTo(1.9967876);
    expect(result.lng).toBeCloseTo(109.5950011);
    expect(result.canonical_url).toContain('/maps/place/Temajuk');
  });

  it('mengembalikan koordinat valid di luar Kab. Sambas', async () => {
    const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn() });
    const result = await uc.execute('https://www.google.com/maps?q=-6.2,106.8');
    expect(result.lat).toBe(-6.2);
    expect(result.lng).toBe(106.8);
  });

  it('MAPS_URL_OUT_OF_BOUNDS bila require_sambas_bounds dan titik luar Sambas', async () => {
    const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn() });
    await expect(
      uc.execute('https://www.google.com/maps?q=-6.2,106.8', {
        requireSambasBounds: true,
      }),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_OUT_OF_BOUNDS' });
  });

  it('parse URL expanded Pendopo (lat negatif, lng ~109)', async () => {
    const url =
      'https://www.google.com/maps/place/Pendopo+Gubernur+Kalimantan+Barat,+Indonesia./' +
      '@-0.0469556,109.3413212,17z/data=!3m1!4b1!4m6!3m5!1s0x2e1d59bb3c5706e5:0xa3c9a1a1f313eec4' +
      '!8m2!3d-0.0469556!4d109.3438961';
    const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn() });
    const result = await uc.execute(url);
    expect(result.lat).toBeCloseTo(-0.0469556, 5);
    expect(result.lng).toBeCloseTo(109.3438961, 5);
  });

  it('Pendopo ditolak bila require_sambas_bounds (wisata)', async () => {
    const url =
      'https://www.google.com/maps/place/Pendopo+Gubernur+Kalimantan+Barat,+Indonesia./' +
      '@-0.0469556,109.3413212,17z/data=!3m1!4b1!4m6!3m5!1s0x2e1d59bb3c5706e5:0xa3c9a1a1f313eec4' +
      '!8m2!3d-0.0469556!4d109.3438961';
    const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn() });
    await expect(
      uc.execute(url, { requireSambasBounds: true }),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_OUT_OF_BOUNDS' });
  });

  it('MAPS_URL_INVALID bila redirect ke host non-allowlist', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(followed('https://accounts.google.com/ServiceLogin'));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    await expect(
      uc.execute('https://maps.app.goo.gl/logintrap'),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_INVALID' });
  });

  it('MAPS_URL_RESOLVE_FAILED saat fetch error', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('network'));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    await expect(
      uc.execute('https://maps.app.goo.gl/down'),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_RESOLVE_FAILED' });
  });

  it('fallback hop manual bila follow tidak mengisi response.url', async () => {
    const long =
      'https://www.google.com/maps/place/Foo/data=!3d1.36!4d109.30';
    const fetchMock = vi
      .fn()
      // 1) follow tanpa url → expandShortUrl jatuh ke manual
      .mockResolvedValueOnce(new Response('', { status: 200 }))
      // 2) hop manual
      .mockResolvedValueOnce(redirect(long));
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
    const result = await uc.execute('https://maps.app.goo.gl/manual');
    expect(result.lat).toBe(1.36);
    expect(result.lng).toBe(109.3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe('share iOS /maps?q=...&ftid=...', () => {
    const FID = '0x31e49ebdc83e9ecf:0xf38f2b5fc616466e';
    const LONG = `https://www.google.com/maps?q=Gunian+D'tebas,+Pusaka,+Kec.+Tebas,+Kabupaten+Sambas,+Kalimantan+Barat&ftid=${FID}&entry=gps&g_st=ic`;
    const PIN = '[null,null,1.2016837999999999,109.10929619999999]';

    function fetchWith(searchBody: string) {
      return vi.fn(async (input: string | Request | URL) => {
        const href = String(input);
        if (href.includes('maps.app.goo.gl')) return followed(LONG);
        if (href.includes('tbm=map')) return new Response(searchBody);
        return new Response('not found', { status: 404 });
      });
    }

    it.each([
      ['id sebelum pin', `null,"${FID}",${PIN},"Gunian"`],
      ['pin sebelum id', `null,${PIN},"${FID}","Gunian"`],
    ])('ambil pin milik feature id (%s)', async (_label, body) => {
      const other = '"0x1:0x2",[null,null,1.4755646,109.2218248],';
      const fetchMock = fetchWith(`@0.5,100.5 ${other}${body}`);
      const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
      const result = await uc.execute(
        'https://maps.app.goo.gl/9ktY8WiDjVLAM18s6?g_st=ic',
      );
      expect(result.lat).toBeCloseTo(1.2016838, 7);
      expect(result.lng).toBeCloseTo(109.1092962, 7);
      expect(result.canonical_url).toContain(`ftid=${FID.replace(':', '%3A')}`);
      const search = new URL(String(fetchMock.mock.calls[1]?.[0]));
      expect(search.searchParams.get('q')).toBe(
        "Gunian D'tebas, Pusaka, Kec. Tebas, Kabupaten Sambas, Kalimantan Barat",
      );
    });

    it('tolak pin tanpa feature id yang cocok', async () => {
      const fetchMock = fetchWith(
        '@1.4755646,109.2218248 "0x31e4c04b13255507:0xf00caa046a1d0da0",[null,null,1.4755646,109.2218248]',
      );
      const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
      await expect(uc.execute(LONG)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_NO_COORDS',
      });
    });

    it('tautan tanpa feature id tetap pakai !3d/@ dari tbm=map', async () => {
      const uc = new ResolveMapsUrlUseCase({
        fetch: fetchWith('!3d1.36!4d109.30'),
      });
      const result = await uc.execute(
        'https://www.google.com/maps?query=Pasar+Sambas',
      );
      expect(result).toMatchObject({ lat: 1.36, lng: 109.3 });
    });
  });

  describe('cadangan embed cid', () => {
    const URL_FID =
      'https://www.google.com/maps?ftid=0x31e49ebdc83e9ecf:0xf38f2b5fc616466e';

    /** Bentuk asli body embed: pasangan id desimal, /g/, lalu pin E7. */
    function embed(cid: string, pin: string, gid = '"/g/11n9r2qmgc"') {
      return `initEmbed([[[127601.4,109.5287979,1.93391195]],[["3595172940494053071","${cid}"],${gid},null,${pin},null]]);`;
    }

    it.each([
      [
        'Temajuk: pin, bukan pusat viewport',
        '0x31e5337401887c35:0x50f63442eed2ad98',
        '5833907829384326552',
        embed('5833907829384326552', '[19660264,1095449078]'),
        { lat: 1.9660264, lng: 109.5449078 },
      ],
      [
        'tanpa /g/, lintang selatan',
        '0x1:0xff',
        '255',
        embed('255', '[-469556,1093438961]', 'null'),
        { lat: -0.0469556, lng: 109.3438961 },
      ],
      [
        'pilih pin cid yang diminta',
        '0x1:0xff',
        '255',
        embed('256', '[12234849,1091403459]') +
          embed('255', '[12016838,1091092962]'),
        { lat: 1.2016838, lng: 109.1092962 },
      ],
    ])('%s', async (_label, fid, cid, body, expected) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(body));
      const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
      await expect(
        uc.execute(`https://www.google.com/maps?ftid=${fid}`),
      ).resolves.toMatchObject(expected);
      expect(fetchMock.mock.calls[0]?.[0]).toBe(
        `https://www.google.com/maps?cid=${cid}&output=embed`,
      );
    });

    it.each([
      ['status error', () => Promise.resolve(new Response('', { status: 500 }))],
      ['fetch gagal', () => Promise.reject(new Error('network'))],
      [
        'cid tidak ada',
        () =>
          Promise.resolve(
            new Response(
              '"1"],"/g/x",null,[12016838,1091092962] [3988.9,109.3,1.36] !3d1.36!4d109.30 @1.36,109.30',
            ),
          ),
      ],
      [
        'pin di luar rentang',
        () =>
          Promise.resolve(
            new Response(
              '"17550293963231348334"],null,null,[950000000,1091092962]',
            ),
          ),
      ],
    ])('NO_COORDS bila embed %s', async (_label, respond) => {
      const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn(respond) });
      await expect(uc.execute(URL_FID)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_NO_COORDS',
      });
    });
  });

  describe('cadangan Nominatim: respons tidak layak', () => {
    const PLACE = 'https://www.google.com/maps/place/Pasar+Sambas';

    it.each([
      ['fetch gagal', () => Promise.reject(new Error('network'))],
      ['status error', () => Promise.resolve(new Response('', { status: 500 }))],
      ['bukan JSON', () => Promise.resolve(new Response('<html>'))],
      ['bukan array', () => Promise.resolve(Response.json({}))],
      ['baris kosong', () => Promise.resolve(Response.json([null]))],
      ['baris bukan objek', () => Promise.resolve(Response.json(['x']))],
      ['tanpa angka', () => Promise.resolve(Response.json([{}]))],
      [
        'di luar rentang',
        () => Promise.resolve(Response.json([{ lat: '95', lon: '109' }])),
      ],
    ])('NO_COORDS bila %s', async (_label, respond) => {
      const uc = new ResolveMapsUrlUseCase({ fetch: vi.fn(respond) });
      await expect(uc.execute(PLACE)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_NO_COORDS',
      });
    });
  });

  describe('expand short link: cabang gagal', () => {
    const SHORT = 'https://maps.app.goo.gl/x';
    /** Follow gagal, lalu hop manual memakai `hops`. */
    function manual(...hops: Array<() => Promise<Response>>) {
      const fetchMock = vi.fn().mockRejectedValueOnce(new Error('follow'));
      for (const hop of hops) fetchMock.mockImplementationOnce(hop);
      return fetchMock;
    }

    it.each([
      ['tanpa Location', 'MAPS_URL_RESOLVE_FAILED', null],
      ['Location tidak valid', 'MAPS_URL_INVALID', 'https://['],
      ['host asing', 'MAPS_URL_INVALID', 'https://evil.test/'],
    ])('hop manual %s', async (_label, errorCode, location) => {
      const res = new Response(null, {
        status: 302,
        headers: location ? { Location: location } : {},
      });
      const uc = new ResolveMapsUrlUseCase({
        fetch: manual(async () => res),
      });
      await expect(uc.execute(SHORT)).rejects.toMatchObject({ errorCode });
    });

    it('hop manual 200: short link dipakai apa adanya', async () => {
      const uc = new ResolveMapsUrlUseCase({
        fetch: manual(async () => new Response('')),
      });
      await expect(uc.execute(SHORT)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_NO_COORDS',
      });
    });

    it('berhenti setelah maxRedirects', async () => {
      const uc = new ResolveMapsUrlUseCase({
        fetch: manual(async () => redirect('https://maps.app.goo.gl/y')),
        maxRedirects: 1,
        timeoutMs: 100,
      });
      await expect(uc.execute(SHORT)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_RESOLVE_FAILED',
      });
    });

    it('batal setelah timeout', async () => {
      const hang = (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('abort')));
        });
      const uc = new ResolveMapsUrlUseCase({ fetch: hang, timeoutMs: 1 });
      await expect(uc.execute(SHORT)).rejects.toMatchObject({
        errorCode: 'MAPS_URL_RESOLVE_FAILED',
      });
      // Embed dan Nominatim juga dibatalkan, bukan menggantung.
      await expect(
        uc.execute('https://www.google.com/maps?q=Pasar&ftid=0x1:0x2'),
      ).rejects.toMatchObject({ errorCode: 'MAPS_URL_NO_COORDS' });
    });

    it('response.url masih short: pakai pin di HTML', async () => {
      const res = new Response('!3d1.36!4d109.30');
      Object.defineProperty(res, 'url', { value: SHORT });
      const uc = new ResolveMapsUrlUseCase({
        fetch: vi.fn().mockResolvedValue(res),
      });
      await expect(uc.execute(SHORT)).resolves.toMatchObject({ lat: 1.36 });
    });

    it('body HTML tak terbaca + response.url short → hop manual', async () => {
      const res = new Response('x');
      Object.defineProperty(res, 'url', { value: SHORT });
      Object.defineProperty(res, 'text', {
        value: () => Promise.reject(new Error('body')),
      });
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(res)
        .mockResolvedValueOnce(redirect('https://www.google.com/maps?q=1.36,109.3'));
      const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock });
      await expect(uc.execute(SHORT)).resolves.toMatchObject({ lat: 1.36 });
    });
  });
});
