/**
 * Subset OpenAPI untuk halaman API publik: empat GET baca kamus.
 * `components` utuh supaya $ref skema tidak putus.
 */

export const PUBLIC_DICTIONARY_PATHS = [
  '/api/v1/words',
  '/api/v1/words/search',
  '/api/v1/words/lemma/{lemma}',
  '/api/v1/words/{id}',
] as const;

export const PUBLIC_DICTIONARY_DESCRIPTION =
  'API publik untuk membaca kamus Melayu Sambas. Tanpa login. Batas 100 permintaan per menit per IP.';

/** Kunci di dokumen Hono memakai `:param`. OpenAPI yang sah memakai `{param}`. */
function toOpenApiPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function toHonoPath(path: string): string {
  return path.replace(/\{([A-Za-z0-9_]+)\}/g, ':$1');
}

const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

type PathItem = Record<string, unknown>;

export interface PublicDictionarySpecInput {
  info?: {
    title?: string;
    version?: string;
    description?: string;
  };
  /** Objek path OpenAPI. Bukan `Record` supaya `PathItemObject` lolos. */
  paths?: object;
  components?: unknown;
}

export function toPublicDictionaryOpenApi<T extends PublicDictionarySpecInput>(
  doc: T,
  serverUrl: string,
): T & {
  info: NonNullable<T['info']> & { description: string };
  paths: Record<string, PathItem>;
  servers: [{ url: string }];
} {
  const sourcePaths = (doc.paths ?? {}) as Record<string, PathItem | undefined>;
  const paths: Record<string, PathItem> = {};
  for (const path of PUBLIC_DICTIONARY_PATHS) {
    const item = sourcePaths[path] ?? sourcePaths[toHonoPath(path)];
    if (!item || item.get == null) continue;
    const kept: PathItem = {};
    for (const [key, value] of Object.entries(item)) {
      if (HTTP_METHODS.has(key) && key !== 'get') continue;
      kept[key] = value;
    }
    paths[toOpenApiPath(path)] = kept;
  }

  return {
    ...doc,
    info: {
      ...doc.info,
      description: PUBLIC_DICTIONARY_DESCRIPTION,
    },
    paths,
    servers: [{ url: serverUrl }],
  };
}
