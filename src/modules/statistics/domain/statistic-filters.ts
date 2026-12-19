import type { AstDocumentV1, AstFieldType, AstFilterFieldType, AstFilterSpec } from './ast';
import { cellAsString, parseBooleanQueryToken } from './ast-filter-utils';

export function inferAstFieldType(ast: AstDocumentV1, field: string): AstFieldType {
  const x = ast.encoding.x;
  if (x?.field === field) return x.type;
  for (const col of ast.encoding.table_columns ?? []) {
    if (col.field === field) {
      return col.type === 'image' || col.type === 'url' ? 'string' : col.type;
    }
  }
  for (const slot of [ast.encoding.y, ast.encoding.series, ast.encoding.slice]) {
    if (slot?.field === field) return slot.type;
  }
  return 'string';
}

/** Spec drawer (enum + boolean + search). Legacy `filter` tanpa `filters[]` disintesis enum. */
export function drawerFilterSpecs(ast: AstDocumentV1): AstFilterSpec[] {
  if (ast.filters?.length) {
    return ast.filters.filter(
      (f) => f.ui === 'enum' || f.ui === 'boolean' || f.ui === 'search',
    );
  }
  if (!ast.filter) return [];
  const { field, eq } = ast.filter;
  const enc = ast.encoding.x;
  const label = enc?.field === field && enc.label ? enc.label : field;
  return [
    {
      field,
      type: inferAstFieldType(ast, field),
      label,
      ui: 'enum',
      default: eq,
    },
  ];
}

export function sortFilterOptionValues(
  type: AstFilterFieldType,
  values: string[],
): string[] {
  const unique = [...new Set(values)];
  if (type === 'year') {
    return unique.sort((a, b) => Number(b) - Number(a));
  }
  if (type === 'int') {
    return unique.sort((a, b) => Number(a) - Number(b));
  }
  return unique.sort((a, b) => a.localeCompare(b, 'id'));
}

export function distinctFieldValues(
  rows: Record<string, unknown>[],
  field: string,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const raw = cellAsString(row, field);
    if (raw === null) continue;
    const v = raw.trim();
    if (v.length === 0 || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function buildConsumerFilterOptions(
  ast: AstDocumentV1,
  upstreamRows: Record<string, unknown>[],
): Record<string, string[]> {
  const specs = drawerFilterSpecs(ast);
  const options: Record<string, string[]> = {};
  for (const spec of specs) {
    if (spec.ui === 'boolean') {
      options[spec.field] = ['false', 'true'];
      continue;
    }
    if (spec.ui === 'search') {
      continue;
    }
    let values = sortFilterOptionValues(
      spec.type,
      distinctFieldValues(upstreamRows, spec.field),
    );
    if (spec.ui === 'enum' && spec.default) {
      const d = spec.default.trim();
      if (d.length > 0 && !values.includes(d)) {
        values = sortFilterOptionValues(spec.type, [...values, d]);
      }
    }
    options[spec.field] = values;
  }
  return options;
}

export type ResolveActiveFiltersResult =
  | { ok: true; active: Record<string, string> }
  | { ok: false; reason: 'FILTER_INVALID' };

/**
 * Query param nama = field AST.
 * Enum: nilai harus ada di `filter_options`.
 * Search: substring case-insensitive; omit / kosong = tidak memotong.
 * Boolean: `true` aktif (potong baris); `false` / omit = tidak memotong.
 */
export function resolveActiveConsumerFilters(
  ast: AstDocumentV1,
  query: Record<string, string | undefined>,
  filterOptions: Record<string, string[]>,
): ResolveActiveFiltersResult {
  const specs = drawerFilterSpecs(ast);
  if (specs.length === 0) {
    return { ok: true, active: {} };
  }

  const active: Record<string, string> = {};

  for (const spec of specs) {
    if (spec.ui === 'search') {
      const fromQuery = query[spec.field]?.trim();
      if (fromQuery && fromQuery.length > 0) {
        active[spec.field] = fromQuery;
      }
      continue;
    }
    if (spec.ui === 'boolean') {
      const token = parseBooleanQueryToken(query[spec.field]);
      const fallback = parseBooleanQueryToken(spec.default) ?? 'false';
      const value = token ?? fallback;
      if (value === 'true') active[spec.field] = 'true';
      continue;
    }

    const allowed = filterOptions[spec.field] ?? [];
    const fromQuery = query[spec.field]?.trim();
    const fallback =
      spec.default ??
      (ast.filter?.field === spec.field ? ast.filter.eq : undefined) ??
      allowed[0];
    const value = fromQuery && fromQuery.length > 0 ? fromQuery : fallback;
    if (!value || (allowed.length > 0 && !allowed.includes(value))) {
      return { ok: false, reason: 'FILTER_INVALID' };
    }
    active[spec.field] = value;
  }

  return { ok: true, active };
}

/** @deprecated gunakan {@link drawerFilterSpecs} */
export const enumFilterSpecs = drawerFilterSpecs;

/** @deprecated gunakan {@link buildConsumerFilterOptions} */
export const buildEnumFilterOptions = buildConsumerFilterOptions;

/** @deprecated gunakan {@link resolveActiveConsumerFilters} */
export const resolveActiveEnumFilters = resolveActiveConsumerFilters;