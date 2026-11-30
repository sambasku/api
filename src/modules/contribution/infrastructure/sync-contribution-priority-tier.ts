import { and, eq, isNull, sql } from 'drizzle-orm';
import { contributions, meanings } from '@/shared/database/drizzle/schema';
import type { AppDatabase, AppTransaction } from '@/shared/database/drizzle/client';

type Db = AppDatabase | AppTransaction;

/**
 * Recompute `contributions.priority_tier` untuk baris pending yang
 * terpengaruh vote pada `target` (aturan #371).
 *
 * - Vote meaning → kontribusi meaning itu + kontribusi word induk.
 * - Vote lain → kontribusi dengan entity_type/entity_id sama.
 */
export async function syncPriorityTiersForVoteTarget(
  db: Db,
  target: { entityType: string; entityId: string },
): Promise<void> {
  const ids = new Set<string>();

  const direct = await db
    .select({ id: contributions.id })
    .from(contributions)
    .where(
      and(
        isNull(contributions.deletedAt),
        eq(contributions.status, 'pending'),
        eq(contributions.entityType, target.entityType),
        eq(contributions.entityId, target.entityId),
      ),
    );
  for (const row of direct) ids.add(row.id);

  if (target.entityType === 'meaning') {
    const [meaning] = await db
      .select({ wordId: meanings.wordId })
      .from(meanings)
      .where(and(eq(meanings.id, target.entityId), isNull(meanings.deletedAt)))
      .limit(1);
    if (meaning?.wordId) {
      const wordContribs = await db
        .select({ id: contributions.id })
        .from(contributions)
        .where(
          and(
            isNull(contributions.deletedAt),
            eq(contributions.status, 'pending'),
            eq(contributions.entityType, 'word'),
            eq(contributions.entityId, meaning.wordId),
          ),
        );
      for (const row of wordContribs) ids.add(row.id);
    }
  }

  if (ids.size === 0) return;
  await recomputePriorityTiersByIds(db, [...ids]);
}

/** Recompute tier untuk id kontribusi pending yang diberikan. */
export async function recomputePriorityTiersByIds(
  db: Db,
  contributionIds: string[],
): Promise<void> {
  if (contributionIds.length === 0) return;

  // Satu UPDATE ... WHERE id IN (...) dengan CASE dari vote match (#371).
  await db.run(sql`
    UPDATE contributions
    SET priority_tier = CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM votes AS v
        LEFT JOIN meanings AS m
          ON contributions.entity_type = 'word'
         AND m.word_id = contributions.entity_id
         AND m.deleted_at IS NULL
        WHERE (
          (
            contributions.entity_type = 'word'
            AND (
              (v.entity_type = 'word' AND v.entity_id = contributions.entity_id)
              OR (v.entity_type = 'meaning' AND v.entity_id = m.id)
            )
          )
          OR (
            contributions.entity_type <> 'word'
            AND v.entity_type = contributions.entity_type
            AND v.entity_id = contributions.entity_id
          )
        )
      ) THEN 0
      WHEN EXISTS (
        SELECT 1 FROM votes AS v
        LEFT JOIN meanings AS m
          ON contributions.entity_type = 'word'
         AND m.word_id = contributions.entity_id
         AND m.deleted_at IS NULL
        WHERE v.value = -1
          AND (
            (
              contributions.entity_type = 'word'
              AND (
                (v.entity_type = 'word' AND v.entity_id = contributions.entity_id)
                OR (v.entity_type = 'meaning' AND v.entity_id = m.id)
              )
            )
            OR (
              contributions.entity_type <> 'word'
              AND v.entity_type = contributions.entity_type
              AND v.entity_id = contributions.entity_id
            )
          )
      ) THEN 1
      ELSE 2
    END
    WHERE id IN (${sql.join(
      contributionIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      AND status = 'pending'
      AND deleted_at IS NULL
  `);
}

/** Helper test/seed: sync semua pending (jarang, mahal). */
export async function syncAllPendingPriorityTiers(db: Db): Promise<void> {
  const rows = await db
    .select({ id: contributions.id })
    .from(contributions)
    .where(and(isNull(contributions.deletedAt), eq(contributions.status, 'pending')));
  await recomputePriorityTiersByIds(
    db,
    rows.map((r) => r.id),
  );
}
