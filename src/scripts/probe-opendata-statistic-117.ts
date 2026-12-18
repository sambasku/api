/**
 * Probe Open Data 117 (hotel) untuk ast tabel kabupaten per tahun.
 * Exit 0 jika kontrak OK untuk 2023 dan 2024.
 */
import {
  applyAstRowFilter,
  injectTableRowNumbers,
  parseAstDocumentV1,
  probeAstAgainstRows,
} from '../modules/statistics/domain/ast';
import { fetchOpendataSambasJsonV1 } from '../modules/statistics/infrastructure/opendata-sambas-json.adapter';

const SOURCE = 'https://opendata.sambas.go.id/json/117';

function astForYear(year: string) {
  return parseAstDocumentV1(
    JSON.stringify({
      reshape: { op: 'identity' },
      filter: { field: 'tahun', eq: year },
      join: {
        local: { entity: 'kabupaten', field: 'name' },
        source: { field: '_' },
        normalize: [],
        aliases: [],
      },
      encoding: {
        x: { field: 'tahun', type: 'year', label: 'Tahun' },
        y: { field: 'keterangan', type: 'string', label: 'Nama hotel' },
        table_columns: [
          { field: 'no', type: 'int', label: 'No' },
          { field: 'keterangan', type: 'string', label: 'Nama hotel' },
          { field: 'jumlah', type: 'string', label: 'Alamat' },
        ],
      },
    }),
  );
}

async function main() {
  const upstream = await fetchOpendataSambasJsonV1(SOURCE, 'data');
  if (!upstream.ok) {
    console.error('FETCH_FAIL', upstream.reason);
    process.exit(1);
  }

  for (const year of ['2023', '2024']) {
    const ast = astForYear(year);
    if (!ast) {
      console.error('AST_INVALID', year);
      process.exit(1);
    }
    let rows = applyAstRowFilter(ast, upstream.rows);
    rows = rows.filter(
      (r) =>
        typeof r.keterangan === 'string' &&
        (r.keterangan as string).trim().length > 0,
    );
    rows = injectTableRowNumbers(ast, rows);
    const probe = probeAstAgainstRows(ast, rows, 'line', 'table');
    if (probe !== 'OK') {
      console.error('PROBE_FAIL', year, probe, 'rows', rows.length);
      process.exit(1);
    }
    console.log('PROBE_OK', year, 'rows', rows.length);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});