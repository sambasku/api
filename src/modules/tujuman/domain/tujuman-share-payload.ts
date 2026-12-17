import { BadRequestError } from '@/shared/errors/app-error';

export const TUJUMAN_SHARE_CAPTION_MAX = 140;

export type TujumanShareMode = 'daily' | 'practice';

export type TujumanSharePayload = {
  copy: string;
  imageUrl: string | null;
  mode: TujumanShareMode;
  caption?: string;
};

export function tujumanWinShareCopy(mode: TujumanShareMode, tries: number): string {
  const n = Number.isFinite(tries) && tries > 0 ? Math.trunc(tries) : 1;
  if (mode === 'practice') {
    return `Menyelesaikan latihan Tujuman dalam ${n} tebakan`;
  }
  return `Menyelesaikan Tujuman harian dalam ${n} tebakan`;
}

export function normalizeTujumanShareCaption(
  raw: string | null | undefined,
): string | undefined {
  if (raw == null) return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  if (s.length > TUJUMAN_SHARE_CAPTION_MAX) {
    throw new BadRequestError('VALIDATION_ERROR', 'Caption terlalu panjang', [
      { field: 'caption', message: `Caption maks ${TUJUMAN_SHARE_CAPTION_MAX} karakter` },
    ]);
  }
  return s;
}

export function buildTujumanSharePayload(input: {
  mode: TujumanShareMode;
  tries: number;
  imageUrl: string;
  caption?: string;
}): string {
  const row: Record<string, unknown> = {
    copy: tujumanWinShareCopy(input.mode, input.tries),
    image_url: input.imageUrl,
    mode: input.mode,
  };
  if (input.caption) row.caption = input.caption;
  return JSON.stringify(row);
}

export function tujumanShareFeedText(p: TujumanSharePayload): string {
  return p.caption ? `${p.copy}\n${p.caption}` : p.copy;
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
  const base: TujumanSharePayload = { copy, imageUrl: safeImageUrl(row.image_url), mode };
  if (typeof row.caption === 'string') {
    const caption = row.caption.trim();
    if (caption) return { ...base, caption };
  }
  return base;
}
