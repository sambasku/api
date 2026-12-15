/** Potong teks untuk copy feed (#94 payload beku). Ellipsis ASCII. */
export function snippetActivityBody(text: string, max = 120): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

/**
 * Payload `discussion_created`: cuplikan isi atau fallback docs
 * (`37-api-activity-feed.md`).
 */
export function discussionCreatedPayload(
  body: string | null | undefined,
): string {
  const t = body?.trim();
  return t ? snippetActivityBody(t, 120) : 'Membuka ruang diskusi';
}

/**
 * Payload feed komentar (kata + entitas + Jinye) - cuplikan isi beku #94.
 * Tanpa teks: fallback media (selaras feed lama `snippet(body || '…')`).
 */
export function commentFeedPayload(input: {
  body?: string | null;
  hasAudio?: boolean;
  hasImage?: boolean;
  stickerId?: string | null;
}): string {
  const t = input.body?.trim();
  if (t) return snippetActivityBody(t, 120);
  if (input.stickerId) return 'Stiker';
  if (input.hasImage) return 'Foto';
  if (input.hasAudio) return 'Rekaman suara';
  return '…';
}

/** Hapus prefiks lama `Jinye :` dari payload beku (#337); jenis ada di footer tile. */
export function stripJinyeFeedPrefix(payload: string): string {
  const t = payload.trim();
  if (t === 'Jinye') return '';
  const prefix = 'Jinye : ';
  if (t.startsWith(prefix)) return t.slice(prefix.length);
  return t;
}

/**
 * Copy body wire feed/timeline Jinye (`jinye_created` / `jinye_quote_created`).
 * Tanpa prefiks "Jinye :"; label jenis di meta/footer klien. Prioritas: teks → Foto → Rekaman suara.
 */
/** Placeholder body feed saat hanya audio (Jinye/komentar). */
export const FEED_AUDIO_ONLY_BODY = 'Rekaman suara' as const;

export function jinyeFeedPayload(input: {
  body?: string | null;
  quoteBody?: string | null;
  imageCount?: number;
  hasAudio?: boolean;
  askLemma?: string | null;
}): string {
  const ask = input.askLemma?.trim();
  if (ask) return `menanyakan makna ${ask}, bantu jawab`;
  const text = (input.quoteBody ?? input.body ?? '').trim();
  if (text) return snippetActivityBody(text, 120);
  if ((input.imageCount ?? 0) > 0) return 'Foto';
  if (input.hasAudio) return 'Rekaman suara';
  return '';
}
