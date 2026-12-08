import { sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { jinyeAuthorMutes } from './schema/jinye-author-mutes.schema';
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

/**
 * Sembunyikan author yang di-mute Jinye oleh viewer.
 * Viewer anonim / kosong → undefined.
 */
export function authorNotMutedByViewer(
  viewerId: string | null | undefined,
  authorUserId: AnySQLiteColumn | SQL,
): SQL | undefined {
  if (!viewerId) return undefined;
  return sql`not exists (
    select 1 from ${jinyeAuthorMutes}
    where ${jinyeAuthorMutes.muterId} = ${viewerId}
      and ${jinyeAuthorMutes.mutedId} = ${authorUserId}
  )`;
}

/**
 * Read-path Jinye: hide bila di-block ATAU di-mute (scope B).
 */
export function authorHiddenOnJinye(
  viewerId: string | null | undefined,
  authorUserId: AnySQLiteColumn | SQL,
): SQL | undefined {
  if (!viewerId) return undefined;
  const block = authorNotBlockedByViewer(viewerId, authorUserId);
  const mute = authorNotMutedByViewer(viewerId, authorUserId);
  if (!block || !mute) return undefined;
  return sql`(${block}) and (${mute})`;
}

/** Kind activity yang ikut filter mute Jinye (scope B). */
export const JINYE_MUTE_ACTIVITY_KINDS = [
  'jinye_created',
  'jinye_comment_created',
  'jinye_reposted',
  'jinye_quote_created',
  'jinye_reacted',
] as const;

/**
 * Activity feed: sembunyikan event jinye.* dari author yang di-mute viewer.
 * Event non-Jinye dari author yang sama tetap tampil.
 */
export function actorNotMutedOnJinyeActivity(
  viewerId: string | null | undefined,
  actorUserId: AnySQLiteColumn | SQL,
  kindCol: AnySQLiteColumn | SQL,
): SQL | undefined {
  if (!viewerId) return undefined;
  const kindsSql = sql.join(
    JINYE_MUTE_ACTIVITY_KINDS.map((k) => sql`${k}`),
    sql`, `,
  );
  return sql`(
    ${kindCol} not in (${kindsSql})
    or not exists (
      select 1 from ${jinyeAuthorMutes}
      where ${jinyeAuthorMutes.muterId} = ${viewerId}
        and ${jinyeAuthorMutes.mutedId} = ${actorUserId}
    )
  )`;
}
