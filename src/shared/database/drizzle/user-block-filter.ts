import { sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { userBlocks } from './schema/user-blocks.schema';

/**
 * Kondisi baca-path: sembunyikan baris yang author-nya diblokir viewer.
 * Viewer anonim / kosong → undefined (tanpa filter). Satu subquery, bukan N+1.
 */
export function authorNotBlockedByViewer(
  viewerId: string | null | undefined,
  authorUserId: AnySQLiteColumn | SQL,
): SQL | undefined {
  if (!viewerId) return undefined;
  return sql`not exists (
    select 1 from ${userBlocks}
    where ${userBlocks.blockerId} = ${viewerId}
      and ${userBlocks.blockedId} = ${authorUserId}
  )`;
}
