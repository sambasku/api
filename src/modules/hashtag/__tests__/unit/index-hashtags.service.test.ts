import { describe, expect, it, vi } from 'vitest';
import { IndexHashtagsService } from '../../application/index-hashtags.service';
import type { HashtagIndexRepository } from '../../domain/hashtag-index.repository';

const sourceKind = 'jinye' as const;
const sourceId = '01JINYE0000000000000000001';
const authorId = '01USER00000000000000000001';
const createdAt = new Date('2026-12-18T00:00:00.000Z');

function letterTags(count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const name = `tag${String.fromCharCode(97 + (i % 26))}${'x'.repeat(Math.floor(i / 26))}`;
    return `#${name}`;
  });
}

describe('IndexHashtagsService', () => {
  function setup(
    overrides: Partial<{
      sourceHasUses: boolean;
      posts: number;
      existing: string[] | ((tags: string[]) => string[]);
      introduced: number;
      now: () => Date;
    }> = {},
  ) {
    const replace = vi.fn<HashtagIndexRepository['replace']>().mockResolvedValue(undefined);
    const clear = vi.fn<HashtagIndexRepository['clear']>().mockResolvedValue(undefined);
    const sourceHasUses = vi
      .fn<HashtagIndexRepository['sourceHasUses']>()
      .mockResolvedValue(overrides.sourceHasUses ?? false);
    const countTaggedPostsSince = vi
      .fn<HashtagIndexRepository['countTaggedPostsSince']>()
      .mockResolvedValue(overrides.posts ?? 0);
    const findExistingTags = vi
      .fn<HashtagIndexRepository['findExistingTags']>()
      .mockImplementation(async (tags: string[]) => {
        const existing = overrides.existing;
        if (typeof existing === 'function') return existing(tags);
        if (existing) return tags.filter((tag) => existing.includes(tag));
        return tags;
      });
    const countIntroducedTagsSince = vi
      .fn<HashtagIndexRepository['countIntroducedTagsSince']>()
      .mockResolvedValue(overrides.introduced ?? 0);
    const repo: HashtagIndexRepository = {
      replace,
      clear,
      sourceHasUses,
      countTaggedPostsSince,
      findExistingTags,
      countIntroducedTagsSince,
    };
    const now = overrides.now ?? (() => new Date());
    const service = new IndexHashtagsService(repo, now);
    return {
      replace,
      clear,
      sourceHasUses,
      countTaggedPostsSince,
      countIntroducedTagsSince,
      service,
    };
  }

  it('empty body skips clear when source belum punya uses (create tanpa tag)', async () => {
    const { replace, clear, sourceHasUses, service } = setup({
      sourceHasUses: false,
    });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: '',
      createdAt,
    });

    expect(sourceHasUses).toHaveBeenCalledWith({ sourceKind, sourceId });
    expect(clear).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('empty body clears uses when source sudah punya uses (edit hapus semua tag)', async () => {
    const { replace, clear, service } = setup({ sourceHasUses: true });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: 'tanpa tag lagi',
      createdAt,
    });

    expect(clear).toHaveBeenCalledWith({ sourceKind, sourceId });
    expect(replace).not.toHaveBeenCalled();
  });

  it('body with tags replaces uses with the normalized list', async () => {
    const wallClock = new Date('2026-12-18T12:00:00.000Z');
    const { replace, clear, service } = setup({ now: () => wallClock });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: 'Halo #Gawai dan #gawai #Sambas',
      createdAt,
    });

    expect(replace).toHaveBeenCalledWith({
      sourceKind,
      sourceId,
      authorId,
      createdAt,
      tags: ['gawai', 'sambas'],
      recordQuota: true,
      quotaAt: wallClock,
    });
    expect(clear).not.toHaveBeenCalled();
  });

  it('quotaAt uses wall clock even when content createdAt is old', async () => {
    const wallClock = new Date('2026-12-18T12:00:00.000Z');
    const oldContent = new Date('2020-01-01T00:00:00.000Z');
    const { replace, service } = setup({ now: () => wallClock });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: '#gawai',
      createdAt: oldContent,
    });

    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({
        createdAt: oldContent,
        quotaAt: wallClock,
        recordQuota: true,
      }),
    );
  });

  it('truncates to 30 tags', async () => {
    const { replace, clear, service } = setup();

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: letterTags(35).join(' '),
      createdAt,
    });

    const call = replace.mock.calls[0] as unknown as [{ tags: string[] }];
    expect(call[0].tags).toHaveLength(30);
    expect(call[0].tags[0]).toBe('taga');
    expect(call[0].tags).not.toContain('tagex');
    expect(clear).not.toHaveBeenCalled();
  });

  it('clearHashtagsForSource delegates to the repo', async () => {
    const { replace, clear, service } = setup();

    await service.clearHashtagsForSource({ sourceKind, sourceId });

    expect(clear).toHaveBeenCalledWith({ sourceKind, sourceId });
    expect(replace).not.toHaveBeenCalled();
  });

  it('melewati index post baru bila kuota 20 post bertag/jam sudah penuh', async () => {
    const { replace, clear, countTaggedPostsSince, service } = setup({ posts: 20 });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: 'halo #gawai',
      createdAt,
    });

    expect(countTaggedPostsSince).toHaveBeenCalledWith(authorId, expect.any(Date));
    expect(replace).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('edit source yang sudah punya uses tetap diindeks walau kuota jam penuh', async () => {
    const { replace, countTaggedPostsSince, service } = setup({
      sourceHasUses: true,
      posts: 20,
    });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: 'edit #gawai',
      createdAt,
    });

    expect(countTaggedPostsSince).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['gawai'], recordQuota: false }),
    );
  });

  it('kuota tag baru harian memotong tag yang belum ada, tag lama tetap', async () => {
    const { replace, clear, service } = setup({
      existing: ['gawai'],
      introduced: 30,
    });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: 'halo #gawai #brandnew #lain',
      createdAt,
    });

    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['gawai'] }),
    );
    expect(clear).not.toHaveBeenCalled();
  });

  it('sisa kuota 1 menyimpan tag baru pertama saja', async () => {
    const { replace, service } = setup({
      existing: [],
      introduced: 29,
    });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: '#alpha #beta',
      createdAt,
    });

    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['alpha'] }),
    );
  });

  it('semua tag baru terpotong mengosongkan uses tanpa gagal', async () => {
    const { replace, clear, service } = setup({
      existing: [],
      introduced: 30,
    });

    await service.indexHashtags({
      sourceKind,
      sourceId,
      authorId,
      body: '#brandnew',
      createdAt,
    });

    expect(replace).not.toHaveBeenCalled();
    expect(clear).toHaveBeenCalledWith({ sourceKind, sourceId });
  });
});
