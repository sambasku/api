import { describe, expect, it } from 'vitest';
import { activityDedupeNeedsUpdate } from '../../domain/activity-dedupe-noop';

describe('activityDedupeNeedsUpdate', () => {
  const visible = { hiddenAt: null, payload: '"apam" sudah pas' };
  const hidden = {
    hiddenAt: new Date('2026-12-18T00:00:00.000Z'),
    payload: '"apam" sudah pas',
  };

  it('skip update bila hidden + payload sama', () => {
    expect(
      activityDedupeNeedsUpdate(visible, {
        hidden: false,
        payload: '"apam" sudah pas',
      }),
    ).toBe(false);
    expect(
      activityDedupeNeedsUpdate(hidden, {
        hidden: true,
        payload: '"apam" sudah pas',
      }),
    ).toBe(false);
  });

  it('butuh update saat flip payload', () => {
    expect(
      activityDedupeNeedsUpdate(visible, {
        hidden: false,
        payload: '"apam" perlu dicek ulang',
      }),
    ).toBe(true);
  });

  it('butuh update saat hide / unhide', () => {
    expect(activityDedupeNeedsUpdate(visible, { hidden: true })).toBe(true);
    expect(activityDedupeNeedsUpdate(hidden, { hidden: false })).toBe(true);
  });

  it('payload undefined = abaikan banding payload', () => {
    expect(activityDedupeNeedsUpdate(visible, { hidden: false })).toBe(false);
    expect(activityDedupeNeedsUpdate(visible, { hidden: true })).toBe(true);
  });
});
