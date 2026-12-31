/**
 * Parse & validasi tautan Google Maps (tanpa Places API).
 * Short link di-expand di use-case lewat fetch redirect.
 */

export {
  inSambasBounds,
  SAMBAS_LAT_MAX,
  SAMBAS_LAT_MIN,
  SAMBAS_LNG_MAX,
  SAMBAS_LNG_MIN,
  SAMBAS_NOMINATIM_VIEWBOX,
} from '@/shared/constants/sambas-bounds';

const MAX_URL_LEN = 2048;
/** Nama lebih panjang dipotong, bukan ditolak. */
const MAX_PLACE_NAME_LEN = 160;

/** Ambil URL https pertama dari teks paste (boleh ada spasi/newline). */
export function extractHttpsUrl(raw: string): string | null {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > MAX_URL_LEN) return null;
  // `'` boleh di dalam URL (mis. nama "D'tebas"); kutip penutup dibuang di bawah.
  const match = /https:\/\/[^\s<>"]+/i.exec(trimmed);
  if (!match) return null;
  let url = match[0].replace(/[.,;)\]']+$/g, '');
  if (url.length > MAX_URL_LEN) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function isAllowedMapsUrl(urlStr: string): boolean {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  if (host === 'maps.app.goo.gl') return true;
  if (host === 'goo.gl' && path.startsWith('/maps')) return true;
  if (host === 'maps.google.com') return true;
  if (
    (host === 'google.com' || host.endsWith('.google.com')) &&
    path.startsWith('/maps')
  ) {
    return true;
  }
  return false;
}

export function isShortMapsUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    return (
      host === 'maps.app.goo.gl' ||
      (host === 'goo.gl' && u.pathname.startsWith('/maps'))
    );
  } catch {
    return false;
  }
}

export type MapsCoords = { lat: number; lng: number };

function finitePair(a: string, b: string): MapsCoords | null {
  const lat = Number(a);
  const lng = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/**
 * Prioritas: pin place `!3d!4d` > kamera `/@lat,lng` > q/ll/query.
 * Beberapa `!3d` bisa muncul; ambil yang terakhir (biasanya pin tempat).
 */
export function extractCoordsFromMapsUrl(urlStr: string): MapsCoords | null {
  let decoded = urlStr;
  try {
    decoded = decodeURIComponent(urlStr);
  } catch {
    // pakai mentah
  }

  const pinMatches = [
    ...decoded.matchAll(/!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/g),
  ];
  if (pinMatches.length > 0) {
    const last = pinMatches[pinMatches.length - 1]!;
    const pair = finitePair(last[1]!, last[2]!);
    if (pair) return pair;
  }

  const at = /@(-?\d+\.?\d*),(-?\d+\.?\d*)/.exec(decoded);
  if (at) {
    const pair = finitePair(at[1]!, at[2]!);
    if (pair) return pair;
  }

  const q = /[?&](?:q|query|ll)=(-?\d+\.?\d*),(-?\d+\.?\d*)/.exec(decoded);
  if (q) {
    const pair = finitePair(q[1]!, q[2]!);
    if (pair) return pair;
  }

  return null;
}

/**
 * Nama tempat dari path `/maps/place/Nama+Tempat/...`, atau dari `q`/`query`
 * (share iOS: `/maps?q=<nama, alamat>&ftid=...`).
 * Dipakai lookup pin bila tautan hanya punya place-id (tanpa !3d/@).
 */
export function extractPlaceNameFromMapsUrl(urlStr: string): string | null {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return null;
  }
  const match = /^\/maps\/place\/([^/]+)/i.exec(u.pathname);
  if (match) {
    let fromPath: string;
    try {
      // Urutan penting: `+` di path = spasi dulu, baru decode `%2B` → `+`
      // (Plus Code `F6HG%2BCFG` tetap utuh).
      fromPath = decodeURIComponent(match[1]!.replace(/\+/g, ' '));
    } catch {
      fromPath = match[1]!.replace(/\+/g, ' ');
    }
    const name = toPlaceName(fromPath);
    if (name) return name;
  }
  // `searchParams` sudah men-decode `+` dan `%XX`.
  return toPlaceName(
    u.searchParams.get('q') ?? u.searchParams.get('query') ?? '',
  );
}

function toPlaceName(raw: string): string | null {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name.length < 3) return null;
  // Kadang hanya "lat,lng" - itu bukan nama.
  if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(name)) return null;
  return name.slice(0, MAX_PLACE_NAME_LEN).trim();
}

/** Alfabet Open Location Code (Plus Code). */
const PLUS_CODE_RE =
  /\b([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,3})\b/i;

/**
 * Ambil Plus Code dari teks/URL place (mis. `F6HG+CFG Sakura Mart…`).
 * Share GPS Google sering bawa Plus Code di path tanpa `!3d`/`@`.
 */
export function extractPlusCodeFromText(text: string): string | null {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    // pakai mentah
  }
  const m = PLUS_CODE_RE.exec(decoded);
  return m?.[1]?.toUpperCase() ?? null;
}

export function extractPlusCodeFromMapsUrl(urlStr: string): string | null {
  const name = extractPlaceNameFromMapsUrl(urlStr);
  if (name) {
    const fromName = extractPlusCodeFromText(name);
    if (fromName) return fromName;
  }
  return extractPlusCodeFromText(urlStr);
}

/**
 * Feature id Google `0x…:0x…` dari path data=`!1s…` atau query `ftid=`.
 * Dipakai cadangan embed `?cid=` (bagian kanan = decimal cid).
 */
export function extractMapsFeatureId(urlStr: string): string | null {
  let decoded = urlStr;
  try {
    decoded = decodeURIComponent(urlStr);
  } catch {
    // mentah
  }
  const m = /(?:!1s|[?&]ftid=)(0x[0-9a-fA-F]+:0x[0-9a-fA-F]+)/.exec(
    decoded,
  );
  return m?.[1]?.toLowerCase() ?? null;
}

/**
 * Pin di body `search?tbm=map` yang bersebelahan dengan feature id ini.
 * Body memuat banyak titik (termasuk tempat lain), jadi pin tanpa id yang
 * cocok tidak boleh dipakai.
 */
export function extractPinForFeatureId(
  body: string,
  featureId: string,
): MapsCoords | null {
  const pin = String.raw`\[null,null,(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]`;
  const id = `"${featureId}"`;
  const m =
    new RegExp(`${id},${pin}`, 'i').exec(body) ??
    new RegExp(`${pin},${id}`, 'i').exec(body);
  return m ? finitePair(m[1]!, m[2]!) : null;
}

/**
 * Pin di body embed `?cid=`: `"<cid>"],"/g/...",null,[latE7,lngE7]`.
 * Titik lain di body (pusat viewport, tempat lain) bukan pin tautan ini.
 */
export function extractEmbedPinForCid(
  body: string,
  cid: string,
): MapsCoords | null {
  const m = new RegExp(
    String.raw`"${cid}"\],(?:"[^"]*"|null),null,\[(-?\d+),(-?\d+)\]`,
  ).exec(body);
  return m
    ? finitePair(String(Number(m[1]) / 1e7), String(Number(m[2]) / 1e7))
    : null;
}

/** Decimal CID dari feature id `0xhex:0xhex` (bagian kanan). */
export function mapsFeatureIdToCid(featureId: string): string | null {
  const right = featureId.split(':')[1];
  if (!right || !/^0x[0-9a-fA-F]+$/.test(right)) return null;
  try {
    return BigInt(right).toString();
  } catch {
    return null;
  }
}

/**
 * Kandidat query Nominatim dari nama Google Maps.
 * Nama penuh Google (dengan "Kec." / "Kabupaten") sering 0 hit;
 * prioritaskan segmen pendek supaya hemat rate limit Nominatim (1 req/dtk).
 *
 * Share GPS tanpa !3d/Plus Code: POI jarang ada di OSM → cadangkan
 * desa/kecamatan dari path (`…, Sentebang, Jawai, Sambas…`).
 */
export function buildPlaceGeocodeCandidates(name: string): string[] {
  const out: string[] = [];
  const push = (raw: string) => {
    const t = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (t.length >= 3 && !out.includes(t)) out.push(t);
  };

  const parts = name
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  // Buang Plus Code di depan segmen ("F6HG+CFG Sakura Mart" → "Sakura Mart").
  const stripPlus = (raw: string) =>
    raw.replace(PLUS_CODE_RE, '').replace(/\s+/g, ' ').trim();

  const stripAdminPrefix = (raw: string) =>
    raw
      .replace(
        /^(kec\.?|kab(?:upaten)?\.?|kota|provinsi|prov\.?)\s+/i,
        '',
      )
      .trim();

  const isStreet = (p: string) => /^(jl\.?|jalan|gg\.?|gang)\b/i.test(p);
  const isNoise = (p: string) =>
    /\b(regency|province|kalimantan|indonesia|west|east|north|south)\b/i.test(
      p,
    ) || /^\d{5}\b/.test(p);

  if (parts[0]) {
    const first = stripPlus(parts[0]);
    if (first) {
      push(first);
      // "Bank BRI ATM - TERAS BRI MATANG SURI" → coba bagian setelah " - "
      const dashParts = first.split(/\s+-\s+/).map((s) => s.trim());
      if (dashParts.length >= 2) {
        push(dashParts[dashParts.length - 1]!);
      }
    } else {
      push(parts[0]);
    }
  }

  const cleaned = parts
    .map((p) => stripAdminPrefix(stripPlus(p)))
    .filter((p) => p.length >= 2);
  if (cleaned.length >= 2) push(cleaned.slice(0, 3).join(' '));

  // Desa / kecamatan dari path alamat (lewati jalan + noise provinsi).
  const localities = parts
    .slice(1)
    .map((p) => stripAdminPrefix(stripPlus(p)))
    .filter(
      (p) =>
        p.length >= 3 &&
        p.length <= 40 &&
        !isStreet(p) &&
        !isNoise(p),
    );
  if (localities.length >= 2) {
    push(`${localities[0]} ${localities[1]}`);
  }
  if (localities[0]) push(localities[0]);

  // Nama tanpa label admin (mis. "Pasar Sambas") tetap dicoba utuh.
  const hasAdmin = /\b(kec\.?|kab(?:upaten)?|kota|provinsi)\b/i.test(name);
  if (!hasAdmin) push(stripPlus(name) || name);

  // Cap 5: hemat rate limit Nominatim.
  return out.slice(0, 5);
}

/** Buang tracking query; URL di DB tetap bersih. */
export function cleanCanonicalMapsUrl(urlStr: string): string {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return urlStr;
  }
  const drop = new Set([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'g_ep',
    'g_st',
    'entry',
  ]);
  for (const key of [...u.searchParams.keys()]) {
    if (drop.has(key) || key.startsWith('utm_')) {
      u.searchParams.delete(key);
    }
  }
  return u.toString();
}
