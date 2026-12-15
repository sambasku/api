import type { JinyeMyAnswer } from '../../domain/entities/jinye.entity';

export type { JinyeMyAnswer };

/** Hitung status makna yang user ini jawab pada satu Jinye. Null bila belum ada. */
export function tallyJinyeAnswers(
  rows: ReadonlyArray<{ status: string; isVerified: boolean }>,
): JinyeMyAnswer | null {
  let verifiedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  for (const row of rows) {
    if (row.status === 'rejected') rejectedCount += 1;
    else if (row.isVerified) verifiedCount += 1;
    else pendingCount += 1;
  }
  const count = verifiedCount + pendingCount + rejectedCount;
  if (count === 0) return null;
  return { count, verifiedCount, pendingCount, rejectedCount };
}
