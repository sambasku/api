import { describe, expect, it } from 'vitest';
import { BadRequestError } from '@/shared/errors/app-error';
import { assertBekesahMarkdown } from '../../application/utils/bekesah-markdown';

const OK_IMAGE =
  '![pasar](https://cdn.jsdelivr.net/gh/sambasku/data@main/icon.png)';

describe('assertBekesahMarkdown', () => {
  it('mengizinkan bold, list, link, dan hashtag nempel', () => {
    const checked = assertBekesahMarkdown('**pagi** di #sambas\n- es kopi');
    expect(checked.plain.length).toBeGreaterThan(0);
    expect(checked.imageCount).toBe(0);
  });

  it('menghitung gambar host allowlist', () => {
    const checked = assertBekesahMarkdown(OK_IMAGE);
    expect(checked.imageCount).toBe(1);
    expect(checked.plain).toBe('pasar');
    const bare = assertBekesahMarkdown(
      '![](https://cdn.jsdelivr.net/gh/sambasku/data@main/icon.png)',
    );
    expect(bare.imageCount).toBe(1);
    expect(bare.plain).toBe('');
  });

  it('menolak heading, tabel, HTML, dan javascript', () => {
    expect(() => assertBekesahMarkdown('# Judul')).toThrow(BadRequestError);
    expect(() => assertBekesahMarkdown('| a | b |\n| --- | --- |')).toThrow(BadRequestError);
    expect(() => assertBekesahMarkdown('hai <script>alert(1)</script>')).toThrow(
      BadRequestError,
    );
    expect(() => assertBekesahMarkdown('[klik](javascript:alert(1))')).toThrow(
      BadRequestError,
    );
  });

  it('menolak gambar di luar host allowlist', () => {
    expect(() =>
      assertBekesahMarkdown('![x](https://evil.example/a.png)'),
    ).toThrow(BadRequestError);
  });
});
