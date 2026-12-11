import { describe, expect, it, vi } from 'vitest';
import { assertNotBlockedInteraction } from '../../application/assert-not-blocked-interaction';

describe('assertNotBlockedInteraction', () => {
  it('throws BLOCKED_INTERACTION when either-way true', async () => {
    const blocks = {
      isBlockedEitherWay: vi.fn(async () => true),
    };
    await expect(
      assertNotBlockedInteraction(blocks, 'a', 'b'),
    ).rejects.toMatchObject({
      errorCode: 'BLOCKED_INTERACTION',
      statusCode: 403,
    });
    expect(blocks.isBlockedEitherWay).toHaveBeenCalledWith('a', 'b');
  });

  it('no-ops when same user or empty peer', async () => {
    const blocks = { isBlockedEitherWay: vi.fn(async () => true) };
    await assertNotBlockedInteraction(blocks, 'a', 'a');
    await assertNotBlockedInteraction(blocks, 'a', null);
    await assertNotBlockedInteraction(blocks, 'a', undefined);
    expect(blocks.isBlockedEitherWay).not.toHaveBeenCalled();
  });

  it('passes when not blocked', async () => {
    const blocks = { isBlockedEitherWay: vi.fn(async () => false) };
    await assertNotBlockedInteraction(blocks, 'a', 'b');
    expect(blocks.isBlockedEitherWay).toHaveBeenCalledWith('a', 'b');
  });
});
