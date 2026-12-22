import { describe, expect, it } from 'vitest';
import {
  coerceSqliteTimestamp,
  mapSqliteTimestamp,
} from '../../sqlite-timestamp';

describe('coerceSqliteTimestamp', () => {
  it('null / undefined', () => {
    expect(coerceSqliteTimestamp(null)).toBeNull();
    expect(coerceSqliteTimestamp(undefined)).toBeNull();
  });

  it('Date lewat', () => {
    const d = new Date('2026-01-02T03:04:05.000Z');
    expect(coerceSqliteTimestamp(d)).toEqual(d);
  });

  it('unix detik jadi Date', () => {
    const sec = 1_700_000_000;
    expect(coerceSqliteTimestamp(sec)?.toISOString()).toBe(
      new Date(sec * 1000).toISOString(),
    );
  });

  it('string ISO', () => {
    expect(coerceSqliteTimestamp('2026-06-15T12:00:00.000Z')?.toISOString()).toBe(
      '2026-06-15T12:00:00.000Z',
    );
  });

  it('mapSqliteTimestamp sama', () => {
    expect(mapSqliteTimestamp(0)?.toISOString()).toBe('1970-01-01T00:00:00.000Z');
  });
});