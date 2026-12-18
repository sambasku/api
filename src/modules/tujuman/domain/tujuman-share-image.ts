import { BadRequestError } from '@/shared/errors/app-error';

/** Kartu OG 1:1 (#524): ~500 logical @2x = 1000px, beberapa KB–puluhan KB. */
export const TUJUMAN_SHARE_MAX_BYTES = 300 * 1024;
export const TUJUMAN_SHARE_MAX_SIDE = 1200;
export const TUJUMAN_SHARE_MIN_SIDE = 200;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function invalid(message: string): never {
  throw new BadRequestError('VALIDATION_ERROR', message, [{ field: 'file', message }]);
}

/**
 * #488: share linimasa hanya menerima PNG grid kecil. Tanpa ini user bisa
 * menayangkan foto apa pun di feed dengan label Tujuman.
 */
export function assertTujumanSharePng(bytes: Uint8Array): void {
  if (bytes.byteLength > TUJUMAN_SHARE_MAX_BYTES) {
    invalid('Gambar share Tujuman terlalu besar (maks 300 KB)');
  }
  // Signature (8) + panjang chunk (4) + "IHDR" (4) + width (4) + height (4).
  if (bytes.byteLength < 24 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    invalid('Gambar share Tujuman harus PNG');
  }
  const isIhdr =
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
  if (!isIhdr) invalid('Gambar share Tujuman harus PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const ok = (n: number) => n >= TUJUMAN_SHARE_MIN_SIDE && n <= TUJUMAN_SHARE_MAX_SIDE;
  if (!ok(width) || !ok(height)) {
    invalid('Ukuran gambar share Tujuman tidak sesuai kartu');
  }
  // #524: kartu feed wajib 1:1.
  if (width !== height) {
    invalid('Gambar share Tujuman harus persegi (1:1)');
  }
}
