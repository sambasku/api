export type UpstreamFetchResult =
  | { ok: true; rows: Record<string, unknown>[] }
  | { ok: false; reason: 'UPSTREAM_DOWN' | 'ENVELOPE_INVALID' | 'TOO_MANY_ROWS' };

const MAX_ROWS = 5000;
const FETCH_TIMEOUT_MS = 15_000;

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Adapter `opendata_sambas_json_v1`.
 * Envelope: { status: 200, data: [ objek datar... ] }
 */
export async function fetchOpendataSambasJsonV1(
  sourceUrl: string,
  rowsPath: string,
  fetchImpl: FetchFn = fetch,
): Promise<UpstreamFetchResult> {
  if (rowsPath !== 'data') {
    return { ok: false, reason: 'ENVELOPE_INVALID' };
  }

  let res: Response;
  try {
    res = await fetchImpl(sourceUrl, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: 'UPSTREAM_DOWN' };
  }

  if (!res.ok) {
    return { ok: false, reason: 'UPSTREAM_DOWN' };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: 'ENVELOPE_INVALID' };
  }

  if (!isPlainObject(body)) {
    return { ok: false, reason: 'ENVELOPE_INVALID' };
  }
  if (body.status !== 200) {
    return { ok: false, reason: 'ENVELOPE_INVALID' };
  }
  if (!Array.isArray(body.data)) {
    return { ok: false, reason: 'ENVELOPE_INVALID' };
  }
  if (body.data.length > MAX_ROWS) {
    return { ok: false, reason: 'TOO_MANY_ROWS' };
  }

  const rows: Record<string, unknown>[] = [];
  for (const item of body.data) {
    if (!isPlainObject(item)) {
      return { ok: false, reason: 'ENVELOPE_INVALID' };
    }
    rows.push(item);
  }
  return { ok: true, rows };
}
