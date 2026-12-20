import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/shared/errors/app-error';
import { ShareWordCardToFeedUseCase } from '../../application/use-cases/share-word-card-to-feed.use-case';
import { parseWordCardSharePayload } from '../../domain/word-card-share-payload';

function png(width = 400, height = 711): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

describe('ShareWordCardToFeedUseCase', () => {
  it('upload + event card_shared dengan payload gambar', async () => {
    const append = vi.fn(async () => 'appended' as const);
    const uc = new ShareWordCardToFeedUseCase(
      { recordCardShare: vi.fn(async () => 'recorded' as const) },
      { append },
      {
        execute: vi.fn(async () => ({
          url: 'https://cdn.example/card.png',
          provider: 'github',
          providerFileId: 'assets/word-card/x.png',
          sha: 'abc',
        })),
      },
    );

    const out = await uc.execute({
      userId: 'user1',
      wordId: 'word1',
      bytes: png(),
      mimeType: 'image/png',
      filename: 'card.png',
      caption: 'Mantap',
    });

    expect(out.imageUrl).toBe('https://cdn.example/card.png');
    expect(out.recorded).toBe(true);
    const stored = (
      append.mock.calls[0] as unknown as [
        { kind: string; dedupeKey: string; payload: string },
      ]
    )[0];
    expect(stored.kind).toBe('card_shared');
    expect(stored.dedupeKey).toMatch(/^card_share:user1:word1:/);
    expect(parseWordCardSharePayload(stored.payload)).toEqual({
      imageUrl: 'https://cdn.example/card.png',
      caption: 'Mantap',
    });
  });

  it('kata tidak ada', async () => {
    const uc = new ShareWordCardToFeedUseCase(
      { recordCardShare: vi.fn(async () => 'word_not_found' as const) },
      { append: vi.fn() },
      { execute: vi.fn() },
    );
    await expect(
      uc.execute({
        userId: 'u',
        wordId: 'missing',
        bytes: png(),
        mimeType: 'image/png',
        filename: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});