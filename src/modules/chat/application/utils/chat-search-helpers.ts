/** Escape % _ \ untuk pola LIKE. */
export function escapeChatLike(q: string): string {
  return q.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** Cuplikan body di sekitar match; hyphen ASCII, tanpa em dash. */
export function chatBodySnippet(body: string, q: string, max = 120): string {
  const text = body.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= max) return text;
  const needle = q.trim().toLowerCase();
  const idx = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (idx < 0) {
    return `${text.slice(0, max - 3).trimEnd()}...`;
  }
  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, start + max);
  const slice = text.slice(start, end).trim();
  return `${start > 0 ? '...' : ''}${slice}${end < text.length ? '...' : ''}`;
}

export function encodeChatSearchCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}\t${id}`, 'utf8').toString(
    'base64url',
  );
}

export function decodeChatSearchCursor(
  cursor: string,
): { createdAt: Date; id: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const tab = raw.indexOf('\t');
    if (tab <= 0) return null;
    const iso = raw.slice(0, tab);
    const id = raw.slice(tab + 1);
    if (!id) return null;
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}
