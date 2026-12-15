export type TujumanShareMode = 'daily' | 'practice';

export type TujumanSharePayload = {
  copy: string;
  imageUrl: string | null;
  mode: TujumanShareMode;
};

export function tujumanWinShareCopy(mode: TujumanShareMode, tries: number): string {
  const n = Number.isFinite(tries) && tries > 0 ? Math.trunc(tries) : 1;
  if (mode === 'practice') {
    return `Menyelesaikan latihan Tujuman dalam ${n} tebakan`;
  }
  return `Menyelesaikan Tujuman harian dalam ${n} tebakan`;
}

export function buildTujumanSharePayload(input: {
  mode: TujumanShareMode;
  tries: number;
  imageUrl: string;
}): string {
  return JSON.stringify({
    copy: tujumanWinShareCopy(input.mode, input.tries),
    image_url: input.imageUrl,
    mode: input.mode,
  });
}

function safeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s.startsWith('https://') && !s.startsWith('http://')) return null;
  return s;
}

/** Payload beku share menang. Null bila bukan JSON yang dikenali. */
export function parseTujumanSharePayload(raw: string | null | undefined): TujumanSharePayload | null {
  if (!raw?.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const row = parsed as Record<string, unknown>;
  const copy = typeof row.copy === 'string' ? row.copy.trim() : '';
  if (!copy) return null;
  const mode: TujumanShareMode = row.mode === 'practice' ? 'practice' : 'daily';
  return { copy, imageUrl: safeImageUrl(row.image_url), mode };
}
