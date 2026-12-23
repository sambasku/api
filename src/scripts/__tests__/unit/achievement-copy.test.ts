import { describe, expect, it } from 'vitest';
import {
  parseApplyFlag,
  planAchievementCopy,
  PREVIOUS_ACHIEVEMENT_COPY,
} from '../../achievement-copy';

const previous = PREVIOUS_ACHIEVEMENT_COPY['kata-panjang']!;
const next = { title: '10 Kata', description: '10 kata usulanmu disetujui.' };
const nextCopy = [{ code: 'kata-panjang', ...next }];
const row = (copy: { title: string; description: string }) => ({
  id: 'a1',
  code: 'kata-panjang',
  ...copy,
});

describe('planAchievementCopy', () => {
  it('teks seed lama → update', () => {
    expect(planAchievementCopy([row(previous)], nextCopy)).toEqual([
      { status: 'update', code: 'kata-panjang', id: 'a1', from: previous, to: next },
    ]);
  });

  it('teks baru → up_to_date (idempotent)', () => {
    expect(planAchievementCopy([row(next)], nextCopy)).toEqual([
      { status: 'up_to_date', code: 'kata-panjang' },
    ]);
  });

  it.each([
    ['title', { ...previous, title: 'Judul Admin' }],
    ['description', { ...previous, description: 'Deskripsi admin' }],
  ])('%s dikurasi admin → dilewati dan dilaporkan', (_field, current) => {
    expect(planAchievementCopy([row(current)], nextCopy)).toEqual([
      { status: 'curated', code: 'kata-panjang', current },
    ]);
  });

  it('baris tidak ada → missing; kode di luar daftar lama diabaikan', () => {
    const extra = { code: 'baru-nanti', title: 'x', description: 'y' };
    expect(planAchievementCopy([], [...nextCopy, extra])).toEqual([
      { status: 'missing', code: 'kata-panjang' },
    ]);
  });
});

describe('parseApplyFlag', () => {
  it('default dry run, menulis hanya dengan --apply', () => {
    expect(parseApplyFlag([])).toBe(false);
    expect(parseApplyFlag(['--apply'])).toBe(true);
  });

  it('argumen tak dikenal ditolak', () => {
    expect(() => parseApplyFlag(['--aply'])).toThrow('--aply');
  });
});
