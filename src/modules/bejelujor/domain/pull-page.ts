// Pemotongan halaman pull di batas `rev`.
//
// Satu snapshot memberi banyak baris dengan `rev` yang sama. Kalau halaman
// dipotong di tengah satu `rev`, klien yang melanjut dari rev terakhir akan
// kehilangan sisa barisnya. Jadi halaman hanya memuat rev yang SELURUH barisnya
// sudah ada di halaman, dan klien lanjut dengan `next_since = cut - 1`.
//
// Syarat progres: satu rev di satu tabel harus < pageRows. Snapshot membatasi
// tiap tabel ke 4.000 baris, dan pageRows = 5.000 (lihat BJ_PULL_PAGE_ROWS).

export interface RevRow {
  rev: number;
}

export interface CutPage<R extends Record<string, RevRow[]>> {
  tables: R;
  /** Null kalau semua tabel muat utuh. */
  nextSince: number | null;
}

/**
 * `tables` berisi hingga pageRows + 1 baris per tabel, urut `rev` naik.
 * Mengembalikan baris yang aman dikirim plus `nextSince`.
 */
export function cutAtRevBoundary<R extends Record<string, RevRow[]>>(
  tables: R,
  pageRows: number,
  since: number,
): CutPage<R> {
  let cut: number | null = null;
  for (const rows of Object.values(tables)) {
    if (rows.length <= pageRows) continue;
    const lastRev = rows[pageRows - 1]!.rev;
    cut = cut === null ? lastRev : Math.min(cut, lastRev);
  }
  if (cut === null) return { tables, nextSince: null };

  const nextSince = cut - 1;
  if (nextSince <= since) {
    // Tidak mungkin terjadi selama batas snapshot dan pageRows dipegang.
    throw new Error(`pull macet: satu rev (${cut}) melebihi halaman ${pageRows} baris`);
  }
  const trimmed = {} as R;
  for (const name of Object.keys(tables) as Array<keyof R>) {
    trimmed[name] = tables[name].filter((r) => r.rev < cut!) as R[typeof name];
  }
  return { tables: trimmed, nextSince };
}
