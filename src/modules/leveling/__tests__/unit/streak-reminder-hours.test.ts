import { describe, expect, it } from 'vitest';
import { isWibQuietHoursOpen } from '../../application/run-streak-reminder.use-case';

describe('isWibQuietHoursOpen', () => {
  it('16:00 WIB terbuka', () => {
    // 09:00 UTC = 16:00 WIB
    expect(isWibQuietHoursOpen(Date.UTC(2026, 9, 28, 9, 0, 0))).toBe(true);
  });

  it('15:59 WIB tutup', () => {
    // 08:59 UTC = 15:59 WIB
    expect(isWibQuietHoursOpen(Date.UTC(2026, 9, 28, 8, 59, 0))).toBe(false);
  });

  it('21:59 WIB terbuka, 22:00 tutup', () => {
    // 14:59 UTC = 21:59 WIB; 15:00 UTC = 22:00 WIB
    expect(isWibQuietHoursOpen(Date.UTC(2026, 9, 28, 14, 59, 0))).toBe(true);
    expect(isWibQuietHoursOpen(Date.UTC(2026, 9, 28, 15, 0, 0))).toBe(false);
  });
});
