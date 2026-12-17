export const HASHTAG_MAX_LEN = 50;
export const HASHTAG_MAX_PER_POST = 30;

const HASHTAG_START = /(^|[^a-zA-Z0-9_])#/g;

function isHashInsideUrl(text: string, hashIndex: number): boolean {
  let start = hashIndex - 1;
  while (start >= 0 && !/\s/.test(text[start]!)) start--;
  start++;
  const beforeHash = text.slice(start, hashIndex);
  return /https?:\/\//i.test(beforeHash);
}

function readTagAt(text: string, from: number): string | null {
  let i = from;
  while (i < text.length && /[a-zA-Z]/.test(text[i]!)) i++;
  const raw = text.slice(from, i);
  if (!raw) return null;
  if (i < text.length && /[a-zA-Z0-9_]/.test(text[i]!)) return null;
  const normalized = raw.toLowerCase();
  if (!/^[a-z]+$/.test(normalized)) return null;
  if (normalized.length > HASHTAG_MAX_LEN) return null;
  return normalized;
}

export function parseHashtags(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const match of text.matchAll(HASHTAG_START)) {
    const prefix = match[1] ?? '';
    const hashIndex = (match.index ?? 0) + prefix.length;
    if (isHashInsideUrl(text, hashIndex)) continue;

    const tag = readTagAt(text, hashIndex + 1);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= HASHTAG_MAX_PER_POST) break;
  }

  return out;
}