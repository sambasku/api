import { BadRequestError } from '@/shared/errors/app-error';
import type { BekesahCursor } from '../../domain/entities/bekesah.entity';

export function encodeBekesahCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.getTime()}:${id}`, 'utf8').toString('base64url');
}

export function decodeBekesahCursor(raw: string | undefined): BekesahCursor | undefined {
  if (!raw) return undefined;
  try {
    const text = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = text.indexOf(':');
    if (sep <= 0) throw new Error('bad');
    const createdAtMs = Number(text.slice(0, sep));
    const id = text.slice(sep + 1);
    if (!Number.isFinite(createdAtMs) || id.length < 20 || id.length > 40) {
      throw new Error('bad');
    }
    return { createdAtMs, id };
  } catch (err) {
    if (err instanceof BadRequestError) throw err;
    throw new BadRequestError(
      'INVALID_CURSOR',
      'Kursor tidak valid. Muat ulang daftarnya ya.',
    );
  }
}
