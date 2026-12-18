import type { AstDocumentV1, AstProbeReason, StatisticChartType } from '../domain/ast';
import {
  applyActiveConsumerFilters,
  applyAstRowFilter,
  injectTableRowNumbers,
  probeAstAgainstRows,
} from '../domain/ast';
import type { StatisticOutputKind } from '../domain/ast-v2';
import {
  fetchOpendataSambasJsonV1,
  type FetchFn,
} from '../infrastructure/opendata-sambas-json.adapter';

function filterEmptyYRows(ast: AstDocumentV1, rows: Record<string, unknown>[]) {
  const { field: yField, emptyAs } = ast.encoding.y;
  const isEmpty = (r: Record<string, unknown>) =>
    typeof r[yField] === 'string' && (r[yField] as string).trim() === '';
  return emptyAs === 'zero'
    ? rows.map((r) => (isEmpty(r) ? { ...r, [yField]: '0' } : r))
    : rows.filter((r) => !isEmpty(r));
}

/** Master dengan table_columns wajib diperlakukan sebagai tabel di read-path. */
export function effectiveOpendataOutputKind(
  ast: AstDocumentV1,
  stored: StatisticOutputKind,
): StatisticOutputKind {
  const hasTable =
    ast.encoding.table_columns != null && ast.encoding.table_columns.length > 0;
  if (stored === 'table' || hasTable) return 'table';
  return stored;
}

export function prepareOpendataV1Rows(
  ast: AstDocumentV1,
  upstreamRows: Record<string, unknown>[],
  activeConsumerFilters: Record<string, string> = {},
): Record<string, unknown>[] {
  const hasDeclarativeFilters = (ast.filters?.length ?? 0) > 0;
  let rows = hasDeclarativeFilters
    ? applyActiveConsumerFilters(ast, upstreamRows, activeConsumerFilters)
    : applyAstRowFilter(ast, upstreamRows);
  rows = filterEmptyYRows(ast, rows);
  rows = injectTableRowNumbers(ast, rows);
  return rows;
}

export function probeOpendataV1Rows(
  ast: AstDocumentV1,
  rows: Record<string, unknown>[],
  chartType: StatisticChartType,
  storedOutputKind: StatisticOutputKind,
): AstProbeReason {
  const outputKind = effectiveOpendataOutputKind(ast, storedOutputKind);
  const chartForProbe = outputKind === 'table' ? 'line' : chartType;
  return probeAstAgainstRows(ast, rows, chartForProbe, outputKind);
}

export function astProbeReasonMessage(reason: AstProbeReason): string {
  switch (reason) {
    case 'INT_PARSE_FAILED':
      return 'Kolom bertipe int tapi nilai bukan angka (mis. alamat hotel pakai type string).';
    case 'ENCODING_INVALID':
      return 'Encoding chart tidak cocok (pie perlu slice; tabel pakai output_kind table).';
    case 'ROWS_MISSING_FIELD':
      return 'Baris upstream kehilangan field yang dipetakan di AST.';
    case 'TOO_MANY_ROWS':
      return 'Terlalu banyak baris setelah filter.';
    case 'RESHAPE_UNSUPPORTED':
      return 'reshape selain identity belum didukung.';
    case 'JOIN_INVALID':
      return 'join.local.entity harus kabupaten atau kecamatan.';
    default:
      return reason;
  }
}

export type OpendataV1ProbeResult =
  | { ok: true; rowCount: number }
  | { ok: false; reason: AstProbeReason | 'UPSTREAM_DOWN' | 'CONTRACT_BROKEN' };

export async function probeOpendataV1Master(input: {
  sourceUrl: string;
  rowsPath: string;
  ast: AstDocumentV1;
  chartType: StatisticChartType;
  outputKind: StatisticOutputKind;
  fetchImpl?: FetchFn;
}): Promise<OpendataV1ProbeResult> {
  const upstream = await fetchOpendataSambasJsonV1(
    input.sourceUrl,
    input.rowsPath,
    input.fetchImpl ?? fetch,
  );
  if (!upstream.ok) {
    return {
      ok: false,
      reason: upstream.reason === 'UPSTREAM_DOWN' ? 'UPSTREAM_DOWN' : 'CONTRACT_BROKEN',
    };
  }
  const rows = prepareOpendataV1Rows(input.ast, upstream.rows);
  const probe = probeOpendataV1Rows(
    input.ast,
    rows,
    input.chartType,
    input.outputKind,
  );
  if (probe !== 'OK') {
    return { ok: false, reason: probe };
  }
  return { ok: true, rowCount: rows.length };
}