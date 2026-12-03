/** Util artikel ensiklopedia: slug, strip markdown, normalisasi tag. */
export {
  ALLOWED_MARKDOWN_IMAGE_HOSTS,
  assertAllowedMarkdownImages,
  extractImageUrls,
  isAllowedImageUrl,
  stripMarkdown,
} from '@/shared/markdown/markdown.utils';

/** Slug dari judul (huruf kecil, hyphen). Sama pola slugifyUsaha. */
export function slugifyArticle(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'artikel'
  );
}

/**
 * Normalisasi satu nama tag -> slug (lowercase, hyphen). Maks 40 char.
 * Semua non-[a-z0-9] (spasi, _, ., &, *, kurung, punct, ZWSP, dll.) jadi
 * hyphen lalu di-collapse. Trim hyphen lagi setelah slice supaya truncate
 * tidak meninggalkan trailing `-`.
 */
export function normalizeTag(name: string): string | null {
  const slug = name
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return slug || null;
}
