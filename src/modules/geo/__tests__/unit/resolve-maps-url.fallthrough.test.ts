import { describe, expect, it, vi } from 'vitest';
import { extractPlaceNameFromMapsUrl } from '../../application/parse-maps-url';
import { ResolveMapsUrlUseCase } from '../../application/resolve-maps-url.use-case';

/** Urutan sumber pin untuk tautan `/maps?q=&ftid=` (sambasku/mobile#633). */
const FID = '0x31e49ebdc83e9ecf:0xf38f2b5fc616466e';
const LINK = `https://www.google.com/maps?q=Gunian&ftid=${FID}`;
const EMBED = '"17550293963231348334"],"/g/11n9r2qmgc",null,[13600000,1093000000]';

type Source = () => Promise<Response>;

const ok = (body: string): Source => async () => new Response(body);
const status500: Source = async () => new Response('', { status: 500 });
const network: Source = () => Promise.reject(new Error('network'));
const osm = ok('[{"lat":"1.25","lon":"109.25"}]');

function sources(search: Source, embed: Source, nominatim: Source) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: string | Request | URL) => {
    const href = String(input);
    const name = href.includes('tbm=map')
      ? 'search'
      : href.includes('output=embed')
        ? 'embed'
        : 'nominatim';
    calls.push(name);
    return { search, embed, nominatim }[name]();
  });
  return { uc: new ResolveMapsUrlUseCase({ fetch: fetchMock }), calls };
}

describe('lookup gagal jatuh ke sumber berikutnya', () => {
  it.each([
    ['gagal jaringan', network],
    ['status 500', status500],
    ['body kosong', ok('')],
    ['pin milik id lain', ok(`"0x1:0x2",[null,null,1.47,109.22] @1.47,109.22`)],
    ['pin tanpa id', ok('[null,null,1.47,109.22] !3d1.47!4d109.22')],
  ])('tbm=map %s: pakai embed cid', async (_label, search) => {
    const { uc, calls } = sources(search, ok(EMBED), osm);
    await expect(uc.execute(LINK)).resolves.toMatchObject({
      lat: 1.36,
      lng: 109.3,
    });
    expect(calls).toEqual(['search', 'embed']);
  });

  it.each([
    ['gagal jaringan', network],
    ['status 500', status500],
    ['tanpa titik', ok('tidak ada')],
  ])('embed %s: pakai Nominatim', async (_label, embed) => {
    const { uc, calls } = sources(network, embed, osm);
    await expect(uc.execute(LINK)).resolves.toMatchObject({
      lat: 1.25,
      lng: 109.25,
    });
    expect(calls).toEqual(['search', 'embed', 'nominatim']);
  });

  it('tbm=map kena timeout: tetap lanjut ke embed', async () => {
    const fetchMock = vi.fn(
      (input: string | Request | URL, init?: RequestInit) =>
        String(input).includes('tbm=map')
          ? new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new Error('abort')),
              );
            })
          : Promise.resolve(new Response(EMBED)),
    );
    const uc = new ResolveMapsUrlUseCase({ fetch: fetchMock, timeoutMs: 1 });
    await expect(uc.execute(LINK)).resolves.toMatchObject({ lat: 1.36 });
  });

  it('pin milik feature id di luar Sambas ditolak bila wajib Sambas', async () => {
    const { uc } = sources(
      ok(`"${FID}",[null,null,-6.2,106.8]`),
      network,
      network,
    );
    await expect(
      uc.execute(LINK, { requireSambasBounds: true }),
    ).rejects.toMatchObject({ errorCode: 'MAPS_URL_OUT_OF_BOUNDS' });
  });

  it('nama 160 karakter utuh, 161 dipotong (q dan path)', () => {
    for (const len of [3, 160, 161]) {
      const name = 'a'.repeat(len);
      for (const url of [
        `https://www.google.com/maps?q=${name}`,
        `https://www.google.com/maps/place/${name}`,
      ]) {
        expect(extractPlaceNameFromMapsUrl(url)).toBe(name.slice(0, 160));
      }
    }
  });
});
