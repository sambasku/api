import { afterEach, describe, expect, it, vi } from 'vitest';

import { revokeDeadTokens } from '../../application/revoke-dead-tokens';

describe('revokeDeadTokens', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gagal mencabut tidak melempar error dan token tidak ikut dilog', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const repo = {
      revokeByFcmTokens: vi.fn().mockRejectedValue(new Error('query gagal: token-rahasia')),
    };
    await expect(
      revokeDeadTokens(repo, { unregistered: ['token-rahasia'] }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).not.toContain('token-rahasia');
  });
});
