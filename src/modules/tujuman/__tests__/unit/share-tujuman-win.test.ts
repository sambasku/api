import { describe, expect, it, vi } from 'vitest';
import { ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { ShareTujumanWinUseCase } from '../../application/share-tujuman-win.use-case';
import { parseTujumanSharePayload } from '../../domain/tujuman-share-payload';
import type { TujumanPlayRecord } from '../../domain/repositories/tujuman.repository';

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
      bytes: new Uint8Array([1, 2, 3]),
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
        bytes: new Uint8Array([1]),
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
        bytes: new Uint8Array([1]),
        mimeType: 'image/png',
        filename: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
