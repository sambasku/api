import { describe, expect, it, vi } from 'vitest';
import { findMentionableUsers } from '../../application/utils/find-mentionable-users';

describe('findMentionableUsers', () => {
  it('kosong → tidak panggil batch', async () => {
    const batch = vi.fn();
    await expect(findMentionableUsers(batch, [])).resolves.toEqual([]);
    expect(batch).not.toHaveBeenCalled();
  });

  it('satu panggilan batch, map avatarUrl null', async () => {
    const batch = vi.fn().mockResolvedValue([
      { id: '01A', username: 'ani', displayName: 'Ani' },
      { id: '01B', username: 'budi', displayName: 'Budi' },
    ]);
    const rows = await findMentionableUsers(batch, ['ani', 'budi']);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith(['ani', 'budi']);
    expect(rows).toEqual([
      { id: '01A', username: 'ani', displayName: 'Ani', avatarUrl: null },
      { id: '01B', username: 'budi', displayName: 'Budi', avatarUrl: null },
    ]);
  });
});
