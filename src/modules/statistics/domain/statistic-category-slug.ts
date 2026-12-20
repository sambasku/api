const SLUG_RE = /^[a-z][a-z0-9_]{1,48}$/;

export function isValidStatisticCategorySlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}