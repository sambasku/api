/**
 * Logika murni ganti teks katalog achievement (tanpa DB).
 * Dipakai `update-achievement-copy.ts`.
 */
export interface AchievementCopy {
  title: string;
  description: string;
}

export interface AchievementCopyRow extends AchievementCopy {
  id: string;
  code: string;
}

/** Teks seed sebelum penyederhanaan nama - patokan "belum dikurasi admin". */
export const PREVIOUS_ACHIEVEMENT_COPY: Readonly<Record<string, AchievementCopy>> = {
  'angkatan-ke-1': {
    title: 'Angkatan Ke-1',
    description: 'Terdaftar sebagai pengguna SambasKu pada angkatan pertama',
  },
  'istana-alwatzikhoebillah': {
    title: 'Istana Alwatzikhoebillah',
    description: 'Bingkai khusus untuk verifikator, admin, dan root (bukan kontributor saja)',
  },
  'beta-tester': {
    title: 'Beta Tester',
    description: 'Pengguna awal yang mengikuti fase closed testing',
  },
  'kata-pertama': {
    title: 'Kata Pertama',
    description: 'Satu usulan kata yang disetujui',
  },
  'kata-panjang': {
    title: 'Kata Panjang',
    description: 'Sepuluh usulan kata yang disetujui',
  },
  'kata-tokoh': {
    title: 'Kata Tokoh',
    description: 'Lima puluh usulan kata yang disetujui',
  },
  'suara-penutur': {
    title: 'Suara Penutur',
    description: 'Lima pelafalan yang disetujui',
  },
  'contoh-berguna': {
    title: 'Contoh Berguna',
    description: 'Sepuluh contoh kalimat yang disetujui',
  },
  'penjaga-pintu': {
    title: 'Penjaga Pintu',
    description: 'Dua puluh lima keputusan verifikasi',
  },
  'penjaga-agung': {
    title: 'Penjaga Agung',
    description: 'Dua ratus lima puluh keputusan verifikasi',
  },
  'bercakap': {
    title: 'Bercakap',
    description: 'Sepuluh komentar yang tayang',
  },
  'betanyar': {
    title: 'Betanyar',
    description: 'Tiga ruang diskusi yang disetujui',
  },
  'penyambung': {
    title: 'Penyambung',
    description: 'Dua puluh balasan diskusi yang tayang',
  },
  'peringkat-juara': {
    title: 'Juara Mingguan',
    description: 'Pernah juara papan peringkat minggu (rank 1)',
  },
  'peringkat-tiga-besar': {
    title: 'Tiga Besar Mingguan',
    description: 'Pernah rank 2 atau 3 di papan peringkat minggu',
  },
  'peringkat-sepuluh': {
    title: 'Sepuluh Besar Mingguan',
    description: 'Pernah rank 4 sampai 10 di papan peringkat minggu',
  },
  'peringkat-papan': {
    title: 'Masuk Papan Mingguan',
    description: 'Pernah rank 11 sampai 30 di papan peringkat minggu',
  },
};

export type AchievementCopyPlanItem =
  /** Masih teks seed lama: aman diganti. */
  | { status: 'update'; code: string; id: string; from: AchievementCopy; to: AchievementCopy }
  /** Sudah memakai teks baru. */
  | { status: 'up_to_date'; code: string }
  /** Title atau description beda dari teks seed lama: dilewati. */
  | { status: 'curated'; code: string; current: AchievementCopy }
  /** Baris tidak ada atau sudah dihapus. */
  | { status: 'missing'; code: string };

function sameCopy(a: AchievementCopy, b: AchievementCopy): boolean {
  return a.title === b.title && a.description === b.description;
}

export function planAchievementCopy(
  rows: readonly AchievementCopyRow[],
  nextCopy: ReadonlyArray<AchievementCopy & { code: string }>,
): AchievementCopyPlanItem[] {
  const rowByCode = new Map(rows.map((row) => [row.code, row]));
  const plan: AchievementCopyPlanItem[] = [];

  for (const { code, title, description } of nextCopy) {
    const from = PREVIOUS_ACHIEVEMENT_COPY[code];
    // Item seed yang lahir setelah penggantian teks ini: bukan urusan skrip.
    if (!from) continue;

    const to = { title, description };
    const row = rowByCode.get(code);
    if (!row) {
      plan.push({ status: 'missing', code });
      continue;
    }
    const current = { title: row.title, description: row.description };
    if (sameCopy(current, to)) plan.push({ status: 'up_to_date', code });
    else if (sameCopy(current, from)) plan.push({ status: 'update', code, id: row.id, from, to });
    else plan.push({ status: 'curated', code, current });
  }
  return plan;
}

/** Hanya `--apply` yang menulis; argumen lain ditolak supaya salah ketik ketahuan. */
export function parseApplyFlag(args: readonly string[]): boolean {
  const unknown = args.filter((arg) => arg !== '--apply');
  if (unknown.length > 0) {
    throw new Error(`Argumen tidak dikenal: ${unknown.join(' ')}. Pakai --apply untuk menulis.`);
  }
  return args.includes('--apply');
}
