import { BadRequestError } from '@/shared/errors/app-error';

export const WORD_CARD_SHARE_CAPTION_MAX = 140;

export type WordCardSharePayload = {
  imageUrl: string;
  caption?: string;
};

export function normalizeWordCardShareCaption(
  raw: string | null | undefined,
): string | undefined {
  if (raw == null) return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  if (s.length > WORD_CARD_SHARE_CAPTION_MAX) {
    throw new BadRequestError('VALIDATION_ERROR', 'Caption terlalu panjang', [
      { field: 'caption', message: `Caption maks ${WORD_CARD_SHARE_CAPTION_MAX} karakter` },
    ]);
  }
  return s;
}

export function buildWordCardSharePayload(input: {
  imageUrl: string;
  caption?: string;
}): string {
  const row: Record<string, unknown> = { image_url: input.imageUrl };
  if (input.caption) row.caption = input.caption;
  return JSON.stringify(row);
}

/** Body feed: copy tetap + caption opsional. */
export function wordCardShareFeedText(
  payload: WordCardSharePayload,
  lemma: string | null,
): string {
  const quoted = lemma ? `"${lemma}"` : null;
  const base = quoted ? `Membagikan kartu · ${quoted}` : 'Membagikan kartu';
  return payload.caption ? `${base}\n${payload.caption}` : base;
}

function safeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s.startsWith('https://') && !s.startsWith('http://')) return null;
  return s;
}

/** Payload beku `card_shared` dengan gambar. Null bila bukan JSON kartu. */
export function parseWordCardSharePayload(
  raw: string | null | undefined,
): WordCardSharePayload | null {
  if (!raw?.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const row = parsed as Record<string, unknown>;
  const imageUrl = safeImageUrl(row.image_url);
  if (!imageUrl) return null;
  const base: WordCardSharePayload = { imageUrl };
  if (typeof row.caption === 'string') {
    const caption = row.caption.trim();
    if (caption) return { ...base, caption };
  }
  return base;
}