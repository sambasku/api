/** Placeholder wilayah di `source_url` / `source_page_url` (selaras `title_template`). */
export type StatisticUrlContext = {
  name: string;
  slug: string;
  code: string | null;
  /** Segmen id vendor dari `ast_json.source_url_map` + `regions.id`. */
  idWilayah: string | null;
};

export const STATISTIC_URL_PLACEHOLDERS = ['name', 'slug', 'code', 'id_wilayah'] as const;

/** Konteks kabupaten bila GET detail tanpa `region_slug` (scope kabupaten). */
export const STATISTIC_KABUPATEN_URL_CONTEXT: StatisticUrlContext = {
  name: 'Kabupaten Sambas',
  slug: 'kabupaten-sambas',
  code: null,
  idWilayah: null,
};

/** Substitusi contoh untuk validasi admin + live probe template. */
export const STATISTIC_URL_PROBE_CONTEXT: StatisticUrlContext = {
  name: 'Selakau Timur',
  slug: 'selakau-timur',
  code: null,
  idWilayah: 'probe-vendor-wilayah-id',
};

const PLACEHOLDER_TOKEN = /[a-zA-Z][a-zA-Z0-9_]*/;

export function statisticUrlHasPlaceholder(value: string): boolean {
  return new RegExp(`\\{${PLACEHOLDER_TOKEN.source}\\}`).test(value);
}

export function listStatisticUrlPlaceholders(value: string): string[] {
  const found = new Set<string>();
  const re = new RegExp(`\\{(${PLACEHOLDER_TOKEN.source})\\}`, 'g');
  for (const m of value.matchAll(re)) {
    const key = m[1];
    if (key) found.add(key);
  }
  return [...found];
}

function encodePlaceholderValue(key: string, raw: string): string {
  if (key === 'slug' || key === 'id_wilayah') return raw;
  return encodeURIComponent(raw);
}

export function applyStatisticUrlTemplate(
  template: string,
  ctx: StatisticUrlContext,
): string {
  const values: Record<string, string | null> = {
    name: ctx.name,
    slug: ctx.slug,
    code: ctx.code ?? '',
    id_wilayah: ctx.idWilayah,
  };
  const re = new RegExp(`\\{(${PLACEHOLDER_TOKEN.source})\\}`, 'g');
  return template.replace(re, (full, key: string) => {
    const raw = values[key];
    if (raw === undefined || raw === null) return full;
    return encodePlaceholderValue(key, raw);
  });
}

export function statisticUrlTemplateRequiresIdWilayah(value: string): boolean {
  return /\{id_wilayah\}/i.test(value);
}

export function resolveStatisticUrlField(
  value: string,
  ctx: StatisticUrlContext,
): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!statisticUrlHasPlaceholder(trimmed)) return trimmed;
  return applyStatisticUrlTemplate(trimmed, ctx);
}

export function validateStatisticUrlField(
  value: string,
): { ok: true } | { ok: false; message: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true };
  if (!statisticUrlHasPlaceholder(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') {
        return { ok: false, message: 'URL harus http atau https' };
      }
      return { ok: true };
    } catch {
      return { ok: false, message: 'URL tidak valid' };
    }
  }
  for (const key of listStatisticUrlPlaceholders(trimmed)) {
    if (!(STATISTIC_URL_PLACEHOLDERS as readonly string[]).includes(key)) {
      return {
        ok: false,
        message: `Placeholder {${key}} tidak didukung. Pakai {name}, {slug}, {code}, atau {id_wilayah}.`,
      };
    }
  }
  const resolved = applyStatisticUrlTemplate(trimmed, STATISTIC_URL_PROBE_CONTEXT);
  try {
    const u = new URL(resolved);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, message: 'URL harus http atau https setelah substitusi' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'URL tidak valid setelah substitusi placeholder' };
  }
}