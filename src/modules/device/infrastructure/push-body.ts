import { stripMarkdown } from '@/shared/markdown/markdown.utils';
import type { PushMessage } from '../application/ports/push-sender.port';

const MARKUP = /<\/?[a-z][^>]*>|<!--/i;

const NAMED_REFERENCES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
]);

const MAX_CODE_POINT = 0x10ffff;

function decodeReference(reference: string, name: string): string {
  if (!name.startsWith('#')) return NAMED_REFERENCES.get(name) ?? reference;
  const code = /^#x/i.test(name)
    ? Number.parseInt(name.slice(2), 16)
    : Number.parseInt(name.slice(1), 10);
  return code >= 1 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : reference;
}

function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<br\b[^>]*>|<\/(?:p|div|h[1-6]|ul|ol|tr|blockquote)\s*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    // Satu kali jalan, supaya `&amp;lt;` jadi `&lt;`, bukan `<`.
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, decodeReference)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Teks polos untuk tray notifikasi OS, yang menampilkan tag HTML dan simbol
 * Markdown apa adanya. Hanya untuk teks tray, BUKAN sanitizer: jangan pakai
 * hasilnya sebagai HTML.
 */
export function pushBodyText(body: string, bodyType: PushMessage['bodyType']): string {
  switch (bodyType) {
    case 'html':
      return htmlToText(body);
    case 'md':
      return stripMarkdown(body);
    case 'webview':
      // Tanpa markup, isinya URL (skema bisa tidak ada): jangan tampilkan.
      return MARKUP.test(body) ? htmlToText(body) : '';
    default:
      return body;
  }
}
