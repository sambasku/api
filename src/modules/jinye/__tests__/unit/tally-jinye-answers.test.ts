import { describe, expect, it } from 'vitest';
import { tallyJinyeAnswers } from '../../application/utils/tally-jinye-answers';

describe('tallyJinyeAnswers', () => {
  it('returns null when there are no rows', () => {
    expect(tallyJinyeAnswers([])).toBeNull();
  });

  it('counts pending, verified, and rejected separately', () => {
    expect(
      tallyJinyeAnswers([
        { status: 'published', isVerified: false },
        { status: 'published', isVerified: true },
        { status: 'rejected', isVerified: false },
        { status: 'published', isVerified: false },
      ]),
    ).toEqual({
      count: 4,
      verifiedCount: 1,
      pendingCount: 2,
      rejectedCount: 1,
    });
  });
});
