import { describe, it, expect } from 'vitest';
import { targetsQuerySchema } from '@/modules/vote/presentation/v1/validators/vote.validator';

const id = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe('targetsQuerySchema', () => {
  it('menolak pantun dan balasan pantun (ganti reaksi multi-emoji)', () => {
    expect(() =>
      targetsQuerySchema.parse({
        targets: `pantun:${id('01PANTUN')},pantun_reply:${id('01REPLY')}`,
      }),
    ).toThrow();
  });

  it('tetap menerima tipe lama (word, meaning, jinye)', () => {
    const parsed = targetsQuerySchema.parse({
      targets: `word:${id('01W')},meaning:${id('01M')},jinye:${id('01J')}`,
    });
    expect(parsed.targets.map((t) => t.entityType)).toEqual([
      'word',
      'meaning',
      'jinye',
    ]);
  });

  it('menolak target komentar (diganti comment react #457)', () => {
    expect(() =>
      targetsQuerySchema.parse({
        targets: `comment:${id('01C')},article_comment:${id('01A')}`,
      }),
    ).toThrow();
  });

  it('menolak tipe yang tidak ada di enum', () => {
    expect(() =>
      targetsQuerySchema.parse({ targets: `bogus:${id('01X')}` }),
    ).toThrow();
  });

  it('menolak id yang bukan 26 karakter', () => {
    expect(() =>
      targetsQuerySchema.parse({ targets: `word:pendek` }),
    ).toThrow();
  });
});
