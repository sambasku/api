import { BadRequestError } from '@/shared/errors/app-error';

/** Batas panjang Markdown deskripsi di 7 modul Eksplorasi. */
export const EXPLORE_MARKDOWN_MAX = 30_000;

/** Batas panjang Markdown bahan di Kuliner. */
export const CUISINE_INGREDIENTS_MD_MAX = 10_000;

/** Host gambar yang diizinkan di konten Markdown (https only). */
export const ALLOWED_MARKDOWN_IMAGE_HOSTS = [
  'ik.imagekit.io',
  'cdn.jsdelivr.net',
  'raw.githubusercontent.com',
  'images.unsplash.com',
] as const;

/**
 * Lucuti markdown jadi plain text untuk FTS, validasi panjang teks murni, atau
 * snippet. Bukan parser lengkap: buang syntax umum (image, link, heading,
 * emphasis, code, quote, hr, table pipe).
 */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}([-*_])\s*\1\s*\1[\s\S]*?$/gm, '')
    .replace(/^\s*\|.*\|\s*$/gm, (line) => line.replace(/\|/g, ' '))
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\r?\n{2,}/g, '\n')
    .trim();
}

export function isAllowedImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (ALLOWED_MARKDOWN_IMAGE_HOSTS as readonly string[]).includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/** Ekstrak semua URL gambar `![alt](url)` dari markdown. */
export function extractImageUrls(md: string): string[] {
  const urls: string[] = [];
  const re = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(md)) !== null) {
    urls.push(match[1]);
  }
  return urls;
}

/**
 * Tolak Markdown yang memuat URL gambar `![alt](url)` di luar host yang
 * diizinkan. Konsisten dengan aturan artikel ensiklopedia.
 */
export function assertAllowedMarkdownImages(
  md: string | null | undefined,
  field = 'description',
): void {
  if (!md) return;
  for (const url of extractImageUrls(md)) {
    if (!isAllowedImageUrl(url)) {
      throw new BadRequestError(
        'IMAGE_URL_NOT_ALLOWED',
        'Ada gambar yang berasal dari luar. Unggah lewat tombol unggah gambar.',
        [{ field, message: 'Ada URL gambar yang tidak didukung' }],
      );
    }
  }
}

/**
 * Normalisasi bahan kuliner menjadi string Markdown: menerima string langsung
 * atau array string legacy (mis. dari usulan pending lama sebelum migrasi).
 */
export function normalizeIngredientsToMarkdown(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(raw)) {
    const lines = raw
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .map((item) => `- ${item}`);
    return lines.length > 0 ? lines.join('\n') : null;
  }
  return null;
}
