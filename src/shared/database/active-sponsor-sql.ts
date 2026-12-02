import { sql } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

/**
 * Subquery tier sponsorship aktif untuk satu user_id (1 baris max).
 * Dipakai di SELECT list komentar/feed tanpa JOIN tambahan.
 */
export function activeSponsorTierSql(userIdColumn: AnySQLiteColumn) {
  return sql<string | null>`(
    SELECT s.tier
    FROM sponsorships s
    WHERE s.user_id = ${userIdColumn}
      AND s.deleted_at IS NULL
      AND s.since <= date('now')
      AND (s.ends_on IS NULL OR s.ends_on >= date('now'))
    LIMIT 1
  )`;
}

/** Field wire user/actor untuk lencana sponsor. */
export function sponsorRoleWireFields(input: {
  deleted?: boolean;
  sponsorTier: string | null | undefined;
  displayedRoleBadge?: string | null;
}) {
  const hidden = input.deleted === true;
  const tier = hidden ? null : (input.sponsorTier ?? null);
  return {
    is_sponsor: tier != null,
    sponsor_tier: tier,
    displayed_role_badge: hidden
      ? null
      : (input.displayedRoleBadge ?? null),
  };
}
