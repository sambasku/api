import { BadRequestError } from '@/shared/errors/app-error';

/** Kartu share @2x; boleh 9:16 atau 1:1. */
export const WORD_CARD_SHARE_MAX_BYTES = 5 * 1024 * 1024;
export const WORD_CARD_SHARE_MAX_SIDE = 2400;
export const WORD_CARD_SHARE_MIN_SIDE = 200;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function invalid(message: string): never {
  throw new BadRequestError('VALIDATION_ERROR', message, [{ field: 'file', message }]);
}

export function assertWordCardSharePng(bytes: Uint8Array): void {
  if (bytes.byteLength > WORD_CARD_SHARE_MAX_BYTES) {
    invalid('Gambar kartu terlalu besar (maks 5 MB)');
  }
  if (bytes.byteLength < 24 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    invalid('Gambar kartu harus PNG');
  }
  const isIhdr =
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
  if (!isIhdr) invalid('Gambar kartu harus PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const ok = (n: number) => n >= WORD_CARD_SHARE_MIN_SIDE && n <= WORD_CARD_SHARE_MAX_SIDE;
  if (!ok(width) || !ok(height)) {
    invalid('Ukuran gambar kartu tidak valid');
  }
}