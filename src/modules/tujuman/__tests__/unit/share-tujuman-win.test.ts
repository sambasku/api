import { describe, expect, it, vi } from 'vitest';
import { BadRequestError, ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { ShareTujumanWinUseCase } from '../../application/share-tujuman-win.use-case';
import { parseTujumanSharePayload } from '../../domain/tujuman-share-payload';
import type { TujumanPlayRecord } from '../../domain/repositories/tujuman.repository';

/** PNG minimal valid untuk validator: signature + IHDR (w x h). Default 1:1 (#524). */
function png(width = 400, height = 400): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

function wonPlay(over: Partial<TujumanPlayRecord> = {}): TujumanPlayRecord {
  return {
    id: 'play1',
    puzzleId: 'puzzle1',
    viewerKey: 'u:user1',
    mode: 'daily',
    dailyDate: '2026-12-15',
    remaining: 3,
    status: 'won',
    guesses: [
      { guess_id: 'g1', guess: 'apam', tiles: ['absent'], status: 'ok' },
      { guess_id: 'g2', guess: 'sambas', tiles: ['correct'], status: 'ok' },
    ],
    solutionLemma: 'sambas',
    ...over,
  };
}

describe('ShareTujumanWinUseCase', () => {
  it('menang menulis satu event dengan copy dan url gambar', async () => {
    const append = vi.fn(async () => 'appended' as const);
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => wonPlay()) },
      { append },
      {
        execute: vi.fn(async () => ({
          url: 'https://cdn.example/grid.png',
          provider: 'github',
          providerFileId: 'assets/tujuman/x.png',
          sha: 'abc',
        })),
      },
    );

    const out = await uc.execute({
      userId: 'user1',
      puzzleId: 'puzzle1',
      bytes: png(),
      mimeType: 'image/png',
      filename: 'grid.png',
    });

    expect(out.tries).toBe(2);
    expect(out.imageUrl).toBe('https://cdn.example/grid.png');
    const stored = (
      append.mock.calls[0] as unknown as [{ payload: string; dedupeKey: string; kind: string }]
    )[0];
    expect(stored.kind).toBe('tujuman_shared');
    expect(stored.dedupeKey).toBe('tujuman_share:user1:puzzle1');
    expect(parseTujumanSharePayload(stored.payload)).toEqual({
      copy: 'Menyelesaikan Tujuman harian dalam 2 tebakan',
      imageUrl: 'https://cdn.example/grid.png',
      mode: 'daily',
    });
  });

  it('kalah ditolak', async () => {
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => wonPlay({ status: 'lost' })) },
      { append: vi.fn() },
      { execute: vi.fn() },
    );
    await expect(
      uc.execute({
        userId: 'user1',
        puzzleId: 'puzzle1',
        bytes: png(),
        mimeType: 'image/png',
        filename: null,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('play akun lain tidak ketemu', async () => {
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => null) },
      { append: vi.fn() },
      { execute: vi.fn() },
    );
    await expect(
      uc.execute({
        userId: 'user1',
        puzzleId: 'puzzle1',
        bytes: png(),
        mimeType: 'image/png',
        filename: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each([
    ['bukan PNG', new Uint8Array(40).fill(1)],
    ['bukan 1:1', png(400, 300)],
    ['terlalu lebar', png(5000, 5000)],
    ['terlalu besar (bytes)', (() => { const b = new Uint8Array(400 * 1024); b.set(png(), 0); return b; })()],
  ])('gambar tidak valid ditolak sebelum upload: %s', async (_name, bytes) => {
    const upload = vi.fn();
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => wonPlay()) },
      { append: vi.fn() },
      { execute: upload },
    );
    await expect(
      uc.execute({ userId: 'user1', puzzleId: 'puzzle1', bytes, mimeType: 'image/png', filename: null }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(upload).not.toHaveBeenCalled();
  });

  it('caption non-empty masuk payload; kosong di-omit', async () => {
    const append = vi.fn(async () => 'appended' as const);
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => wonPlay()) },
      { append },
      {
        execute: vi.fn(async () => ({
          url: 'https://cdn.example/grid.png',
          provider: 'github',
          providerFileId: 'assets/tujuman/x.png',
          sha: 'abc',
        })),
      },
    );

    await uc.execute({
      userId: 'user1',
      puzzleId: 'puzzle1',
      bytes: png(),
      mimeType: 'image/png',
      filename: 'grid.png',
      caption: '  Hebat!  ',
    });
    const stored = (
      append.mock.calls[0] as unknown as [{ payload: string }]
    )[0];
    expect(parseTujumanSharePayload(stored.payload)).toEqual({
      copy: 'Menyelesaikan Tujuman harian dalam 2 tebakan',
      imageUrl: 'https://cdn.example/grid.png',
      mode: 'daily',
      caption: 'Hebat!',
    });

    append.mockClear();
    await uc.execute({
      userId: 'user1',
      puzzleId: 'puzzle1',
      bytes: png(),
      mimeType: 'image/png',
      filename: 'grid.png',
      caption: '   ',
    });
    const stored2 = (
      append.mock.calls[0] as unknown as [{ payload: string }]
    )[0];
    expect(parseTujumanSharePayload(stored2.payload)).toEqual({
      copy: 'Menyelesaikan Tujuman harian dalam 2 tebakan',
      imageUrl: 'https://cdn.example/grid.png',
      mode: 'daily',
    });
    expect('caption' in JSON.parse(stored2.payload)).toBe(false);
  });

  it('caption >140 ditolak sebelum upload', async () => {
    const upload = vi.fn();
    const uc = new ShareTujumanWinUseCase(
      { findPlay: vi.fn(async () => wonPlay()) },
      { append: vi.fn() },
      { execute: upload },
    );
    await expect(
      uc.execute({
        userId: 'user1',
        puzzleId: 'puzzle1',
        bytes: png(),
        mimeType: 'image/png',
        filename: null,
        caption: 'x'.repeat(141),
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(upload).not.toHaveBeenCalled();
  });
});
