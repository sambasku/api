import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  contributions,
  meaningTranslations,
  meanings,
  searchMisses,
  wordVariants,
  words,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase, AppTransaction } from '@/shared/database/drizzle/client';
import { normalizeSearchMissTerm } from '../domain/normalize-term';
import type { SearchMissDirection } from '../domain/entities/search-miss.entity';

type Db = AppDatabase | AppTransaction;

async function isLemmaFulfilled(db: Db, term: string): Promise<boolean> {
  const [lemmaHit] = await db
    .select({ id: words.id })
    .from(words)
    .where(
      and(
        eq(sql`lower(${words.lemma})`, term),
        eq(words.status, 'published'),
        isNull(words.deletedAt),
      ),
    )
    .limit(1);
  if (lemmaHit) return true;

  const [variantHit] = await db
    .select({ id: wordVariants.id })
    .from(wordVariants)
    .innerJoin(words, eq(words.id, wordVariants.wordId))
    .where(
      and(
        eq(sql`lower(trim(${wordVariants.form}))`, term),
        isNull(wordVariants.deletedAt),
        eq(words.status, 'published'),
        isNull(words.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(variantHit);
}

async function isTranslationFulfilled(db: Db, term: string): Promise<boolean> {
  const [hit] = await db
    .select({ id: meaningTranslations.id })
    .from(meaningTranslations)
    .innerJoin(
      meanings,
      and(eq(meanings.id, meaningTranslations.meaningId), isNull(meanings.deletedAt)),
    )
    .innerJoin(words, eq(words.id, meanings.wordId))
    .where(
      and(
        eq(sql`lower(trim(${meaningTranslations.translationText}))`, term),
        eq(words.status, 'published'),
        isNull(words.deletedAt),
        isNull(meaningTranslations.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(hit);
}

async function hasPendingForMiss(db: Db, missId: string): Promise<boolean> {
  const [pending] = await db
    .select({ id: contributions.id })
    .from(contributions)
    .where(
      and(
        eq(contributions.searchMissId, missId),
        eq(contributions.status, 'pending'),
        isNull(contributions.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(pending);
}

/** Recompute denorm flags untuk satu miss aktif. */
export async function syncSearchMissFlagsById(db: Db, missId: string): Promise<void> {
  const [miss] = await db
    .select({
      id: searchMisses.id,
      term: searchMisses.term,
      direction: searchMisses.direction,
      isFulfilled: searchMisses.isFulfilled,
      hasPendingContribution: searchMisses.hasPendingContribution,
    })
    .from(searchMisses)
    .where(and(eq(searchMisses.id, missId), isNull(searchMisses.deletedAt)))
    .limit(1);
  if (!miss) return;

  const fulfilled =
    miss.direction === 'translation'
      ? await isTranslationFulfilled(db, miss.term)
      : await isLemmaFulfilled(db, miss.term);
  const pending = await hasPendingForMiss(db, missId);

  if (miss.isFulfilled === fulfilled && miss.hasPendingContribution === pending) return;

  await db
    .update(searchMisses)
    .set({
      isFulfilled: fulfilled,
      hasPendingContribution: pending,
      updatedAt: new Date(),
    })
    .where(eq(searchMisses.id, missId));
}

/** Recompute flags untuk miss unik term+direction (aktif). */
export async function syncSearchMissFlagsByTerm(
  db: Db,
  term: string,
  direction: SearchMissDirection,
): Promise<void> {
  const normalized = normalizeSearchMissTerm(term);
  if (!normalized) return;
  const [miss] = await db
    .select({ id: searchMisses.id })
    .from(searchMisses)
    .where(
      and(
        eq(searchMisses.term, normalized),
        eq(searchMisses.direction, direction),
        isNull(searchMisses.deletedAt),
      ),
    )
    .limit(1);
  if (!miss) return;
  await syncSearchMissFlagsById(db, miss.id);
}

/**
 * Setelah word publish / soft-delete / unpublish: sync semua miss yang
 * bisa match lemma, variant forms, atau translations kata itu.
 */
export async function syncSearchMissFlagsForPublishedWord(
  db: Db,
  word: { id: string; lemma: string },
): Promise<void> {
  const missIds = new Set<string>();

  const lemmaNorm = normalizeSearchMissTerm(word.lemma);
  if (lemmaNorm) {
    const [lemmaMiss] = await db
      .select({ id: searchMisses.id })
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.term, lemmaNorm),
          eq(searchMisses.direction, 'lemma'),
          isNull(searchMisses.deletedAt),
        ),
      )
      .limit(1);
    if (lemmaMiss) missIds.add(lemmaMiss.id);
  }

  const variants = await db
    .select({ form: wordVariants.form })
    .from(wordVariants)
    .where(and(eq(wordVariants.wordId, word.id), isNull(wordVariants.deletedAt)));
  for (const v of variants) {
    const form = normalizeSearchMissTerm(v.form);
    if (!form) continue;
    const [m] = await db
      .select({ id: searchMisses.id })
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.term, form),
          eq(searchMisses.direction, 'lemma'),
          isNull(searchMisses.deletedAt),
        ),
      )
      .limit(1);
    if (m) missIds.add(m.id);
  }

  const translationRows = await db
    .select({ text: meaningTranslations.translationText })
    .from(meaningTranslations)
    .innerJoin(
      meanings,
      and(eq(meanings.id, meaningTranslations.meaningId), isNull(meanings.deletedAt)),
    )
    .where(
      and(
        eq(meanings.wordId, word.id),
        isNull(meaningTranslations.deletedAt),
      ),
    );
  for (const row of translationRows) {
    const text = normalizeSearchMissTerm(row.text);
    if (!text) continue;
    const [m] = await db
      .select({ id: searchMisses.id })
      .from(searchMisses)
      .where(
        and(
          eq(searchMisses.term, text),
          eq(searchMisses.direction, 'translation'),
          isNull(searchMisses.deletedAt),
        ),
      )
      .limit(1);
    if (m) missIds.add(m.id);
  }

  for (const id of missIds) {
    await syncSearchMissFlagsById(db, id);
  }
}

/** Repair / test: sync semua miss aktif (mahal). */
export async function backfillAllSearchMissFlags(db: Db): Promise<void> {
  const rows = await db
    .select({ id: searchMisses.id })
    .from(searchMisses)
    .where(isNull(searchMisses.deletedAt));
  for (const row of rows) {
    await syncSearchMissFlagsById(db, row.id);
  }
}

/** Batch sync by ids (hook review yang sudah punya daftar miss). */
export async function syncSearchMissFlagsByIds(db: Db, missIds: string[]): Promise<void> {
  const unique = [...new Set(missIds.filter(Boolean))];
  if (unique.length === 0) return;
  for (const id of unique) {
    await syncSearchMissFlagsById(db, id);
  }
}
