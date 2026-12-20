import { HASHTAG_MAX_LEN } from '@/modules/hashtag/domain/parse-hashtags';

export const HUB_SEARCH_KINDS = [
  'hashtag',
  'user',
  'word',
  'content',
  'explore',
] as const;
export type HubSearchKind = (typeof HUB_SEARCH_KINDS)[number];

const KIND_SET = new Set<string>(HUB_SEARCH_KINDS);

/** Strip `#`, lower, keep a-z only. Invalid/empty → null. */
export function normalizeHashtagPrefix(raw: string): string | null {
  const tag = raw
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!tag || tag.length > HASHTAG_MAX_LEN) return null;
  return tag;
}

/** Trim; empty → ''. */
export function normalizeHubQuery(raw: string): string {
  return raw.trim();
}

/**
 * Parse `kinds` CSV. Unknown tokens ignored.
 * Empty / missing → all kinds.
 */
export function parseHubKinds(raw: string | null | undefined): HubSearchKind[] {
  if (!raw || !raw.trim()) return [...HUB_SEARCH_KINDS];
  const out: HubSearchKind[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const k = part.trim().toLowerCase();
    if (!KIND_SET.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(k as HubSearchKind);
  }
  return out.length > 0 ? out : [...HUB_SEARCH_KINDS];
}

/** Escape `%` `_` `\` for SQLite LIKE … ESCAPE '\\'. */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
