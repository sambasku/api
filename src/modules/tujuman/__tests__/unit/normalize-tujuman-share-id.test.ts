import { describe, expect, it } from 'vitest';
import { normalizeTujumanShareId } from '../../domain/normalize-tujuman-share-id';

describe('normalizeTujumanShareId (#512)', () => {
  it('strip satu prefix tujuman:', () => {
    expect(normalizeTujumanShareId('tujuman:01ABC000000000000000000001')).toBe(
      '01ABC000000000000000000001',
    );
  });

  it('ULID polos tidak diubah', () => {
    expect(normalizeTujumanShareId('01ABC000000000000000000001')).toBe(
      '01ABC000000000000000000001',
    );
  });

  it('trim whitespace', () => {
    expect(normalizeTujumanShareId('  tujuman:01ABC000000000000000000001  ')).toBe(
      '01ABC000000000000000000001',
    );
  });

  it('tolak daily/practice/kosong', () => {
    expect(normalizeTujumanShareId('daily')).toBeNull();
    expect(normalizeTujumanShareId('practice')).toBeNull();
    expect(normalizeTujumanShareId('')).toBeNull();
    expect(normalizeTujumanShareId('   ')).toBeNull();
    expect(normalizeTujumanShareId(null)).toBeNull();
  });

  it('double-prefix hanya strip sekali', () => {
    expect(normalizeTujumanShareId('tujuman:tujuman:01ABC')).toBe('tujuman:01ABC');
  });
});
