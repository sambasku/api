import { BadRequestError, ValidationError } from '@/shared/errors/app-error';
import {
  assertAllowedMarkdownImages,
  extractImageUrls,
  stripMarkdown,
} from '@/shared/markdown/markdown.utils';

/** ATX heading (`# judul`). `#sambas` nempel bukan heading. */
const HEADING = /^[ \t]{0,3}#{1,6}[ \t]+\S/m;
/** Baris pemisah tabel markdown. */
const TABLE = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/m;
const RAW_HTML = /<\/?[a-zA-Z][^>\n]*>/;

export interface BekesahMarkdownCheck {
  plain: string;
  imageCount: number;
}

/**
 * Subset v1: bold, italic, link, list, image.
 * Heading dan tabel ditolak (bentrok hashtag). HTML / javascript ditolak.
 */
export function assertBekesahMarkdown(body: string): BekesahMarkdownCheck {
  if (/javascript\s*:/i.test(body) || RAW_HTML.test(body)) {
    throw new BadRequestError(
      'BEKESAH_MARKDOWN_DENIED',
      'HTML dan skrip tidak boleh dipakai di Bekesah.',
      [{ field: 'body_markdown', message: 'HTML dan skrip tidak boleh dipakai.' }],
    );
  }
  if (HEADING.test(body) || TABLE.test(body)) {
    throw new BadRequestError(
      'BEKESAH_MARKDOWN_DENIED',
      'Judul dan tabel belum bisa dipakai di Bekesah.',
      [{ field: 'body_markdown', message: 'Judul dan tabel belum bisa dipakai.' }],
    );
  }
  assertAllowedMarkdownImages(body, 'body_markdown');
  return {
    plain: stripMarkdown(body).trim(),
    imageCount: extractImageUrls(body).length,
  };
}

export function assertBekesahHasContent(input: {
  plain: string;
  imageCount: number;
  hasLocation: boolean;
}): void {
  if (input.plain.length > 0 || input.imageCount > 0 || input.hasLocation) return;
  throw new ValidationError([
    {
      field: 'body_markdown',
      message: 'Isi teks, gambar, atau pin lokasi dulu ya.',
    },
  ]);
}
