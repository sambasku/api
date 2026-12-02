import { and, asc, desc, eq, gte, inArray, isNull, isNotNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import {
  auditLogs,
  comments,
  contributions,
  examples,
  languages,
  meanings,
  meaningTranslations,
  pronunciations,
  discussionReplies,
  discussions,
  pantuns,
  pantunReplies,
  articles,
  articleComments,
  jinye,
  jinyeComments,
  placeComments,
  usahaComments,
  cuisineComments,
  eventComments,
  karyaComments,
  users,
  userSkips,
  votes,
  wordImages,
  meaningVoteCounts,
  wordAudios,
  wordClasses,
  words,
} from '@/shared/database/drizzle/schema';
import { VOTING_WARGA_USER_ID } from '@/shared/constants/voting-warga';
import {
  lastNDaysWib,
  windowStartFromDays,
  wibDateString,
} from '@/modules/app-engagement/domain/wib';
import type { PeriksaKataStats } from '../domain/entities/periksa-kata-stats.entity';
import type { AppDatabase, AppTransaction } from '@/shared/database/drizzle/client';
import { ilikeCompat } from '@/shared/database/drizzle/ilike-compat';
import { feedSafeUsageLabelsSql } from '@/shared/database/drizzle/usage-label-filters';
import { publicAccountDisplayName, publicAccountName } from '@/shared/constants/deleted-account';
import { NotFoundError } from '@/shared/errors/app-error';
import { seededShuffle } from '@/shared/utils/seeded-shuffle';
import { syncPriorityTiersForVoteTarget } from '@/modules/contribution/infrastructure/sync-contribution-priority-tier';

import type {
  AdminVoteCursor,
  AdminVoteListFilter,
  AdminVoteListResult,
  AdminVoteListItem,
  AdminTopVoteTarget,
  WordVotersListFilter,
  WordVotersListResult,
  TargetVoterListItem,
  TargetVotersListResult,
  ToggleVoteResult,
  VoteCounts,
  VoteDeckListOptions,
  VoteDeckListResult,
  VoteDeckMeaning,
  VoteHistoryItem,
  VoteHistoryListOptions,
  VoteHistoryListResult,
  VoteHistoryWord,
  VoteRepository,
  VoteTarget,
  VoteTargetType,
} from '../domain/repositories/vote.repository';
import { isPlaceholderMeaningText } from '@/modules/word/application/utils/normalize-meaning-text';
import { encodeAdminCursor, encodeVoteDeckCursor } from '../domain/repositories/vote.repository';

export const voteTargetKey = (t: VoteTarget): string => `${t.entityType}:${t.entityId}`;

const PREVIEW_MAX = 120;

function clipPreview(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  if (t.length <= PREVIEW_MAX) return t;
  return `${t.slice(0, PREVIEW_MAX - 1)}…`;
}

/**
 * Label vote makna untuk panel admin. Definisi placeholder "-" bukan
 * teks: lemma dulu, lalu definisi sungguhan atau padanan pertama.
 */
export function meaningVotePreview(
  lemma: string | null,
  definition: string | null,
  translation: string | null,
): string | null {
  const head = lemma?.trim() ?? '';
  const definitionText = definition?.trim() ?? '';
  const translationText = translation?.trim() ?? '';
  const gloss = !isPlaceholderMeaningText(definitionText)
    ? definitionText
    : !isPlaceholderMeaningText(translationText)
      ? translationText
      : '';
  const label = gloss ? (head ? `${head} · ${gloss}` : gloss) : head;
  return label ? clipPreview(label) : null;
}

/** Baris pertama pantun dari kolom JSON `lines` (string sudah di-parse Drizzle). */
function firstPantunLine(lines: unknown): string | null {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const first = lines.find((l): l is string => typeof l === 'string' && l.trim().length > 0);
  return first ?? null;
}


function mapMeaningProposerFields(row: {
  proposerGuest: string | null;
  proposerUsername: string | null;
  proposerDisplayName: string | null;
  proposerDeletedAt: Date | null;
}): { contributorUsername: string | null; contributorDisplayName: string | null } {
  const guest = row.proposerGuest?.trim() || null;
  const username = publicAccountName(row.proposerUsername, row.proposerDeletedAt);
  const displayName =
    guest || publicAccountDisplayName(row.proposerDisplayName, row.proposerUsername, row.proposerDeletedAt);
  if (!username && !displayName) {
    return { contributorUsername: null, contributorDisplayName: null };
  }
  return { contributorUsername: username, contributorDisplayName: displayName };
}


function meaningProposerSelectSql() {
  return {
    proposerGuest: sql<string | null>`(
      select ${contributions.guestDisplayName} from ${contributions}
      where ${contributions.entityType} = 'meaning'
        and ${contributions.entityId} = ${meanings.id}
        and ${contributions.action} = 'create'
        and ${contributions.deletedAt} is null
      order by ${contributions.createdAt} asc
      limit 1
    )`,
    proposerUsername: sql<string | null>`COALESCE(
      (select ${users.username} from ${contributions}
        inner join ${users} on ${users.id} = ${contributions.userId}
       where ${contributions.entityType} = 'meaning'
         and ${contributions.entityId} = ${meanings.id}
         and ${contributions.action} = 'create'
         and ${contributions.deletedAt} is null
       order by ${contributions.createdAt} asc limit 1),
      (select ${users.username} from ${users} where ${users.id} = ${meanings.createdBy})
    )`,
    proposerDisplayName: sql<string | null>`COALESCE(
      (select ${users.displayName} from ${contributions}
        inner join ${users} on ${users.id} = ${contributions.userId}
       where ${contributions.entityType} = 'meaning'
         and ${contributions.entityId} = ${meanings.id}
         and ${contributions.action} = 'create'
         and ${contributions.deletedAt} is null
       order by ${contributions.createdAt} asc limit 1),
      (select ${users.displayName} from ${users} where ${users.id} = ${meanings.createdBy})
    )`,
    proposerDeletedAt: sql<Date | null>`COALESCE(
      (select ${users.deletedAt} from ${contributions}
        inner join ${users} on ${users.id} = ${contributions.userId}
       where ${contributions.entityType} = 'meaning'
         and ${contributions.entityId} = ${meanings.id}
         and ${contributions.action} = 'create'
         and ${contributions.deletedAt} is null
       order by ${contributions.createdAt} asc limit 1),
      (select ${users.deletedAt} from ${users} where ${users.id} = ${meanings.createdBy})
    )`,
  };
}

export class VoteRepositoryImpl implements VoteRepository {
  constructor(private readonly db: AppDatabase) {}

  async targetExists(target: VoteTarget): Promise<boolean> {
    // Lima blok serupa, bukan satu helper generik: akses kolom per tabel
    // secara structural lebih mudah dibaca (dan type-safe) daripada
    // berkelahi dengan generics Drizzle lintas tabel.
    switch (target.entityType) {
      case 'word': {
        const rows = await this.db
          .select({ id: words.id })
          .from(words)
          .where(and(eq(words.id, target.entityId), isNull(words.deletedAt)))
          .limit(1);
        return rows.length > 0;
      }
      case 'meaning': {
        // Hanya makna published yang belum dihapus. Status kata induk tidak
        // ikut dicek di sini: endpoint counts/deck sudah memfilter, dan
        // jalur tulis cukup menolak target mati (404). Tambah cek kata bisa
        // memblokir vote sah saat status kata masih draft sementara makna
        // sudah published (jalur kontribusi).
        const rows = await this.db
          .select({ id: meanings.id })
          .from(meanings)
          .where(
            and(
              eq(meanings.id, target.entityId),
              isNull(meanings.deletedAt),
              eq(meanings.status, 'published'),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'example': {
        const rows = await this.db
          .select({ id: examples.id })
          .from(examples)
          .where(and(eq(examples.id, target.entityId), isNull(examples.deletedAt)))
          .limit(1);
        return rows.length > 0;
      }
      case 'pronunciation': {
        const rows = await this.db
          .select({ id: pronunciations.id })
          .from(pronunciations)
          .where(and(eq(pronunciations.id, target.entityId), isNull(pronunciations.deletedAt)))
          .limit(1);
        return rows.length > 0;
      }
      case 'word_image': {
        const rows = await this.db
          .select({ id: wordImages.id })
          .from(wordImages)
          .where(and(eq(wordImages.id, target.entityId), isNull(wordImages.deletedAt)))
          .limit(1);
        return rows.length > 0;
      }
      case 'comment': {
        const rows = await this.db
          .select({ id: comments.id })
          .from(comments)
          .where(and(eq(comments.id, target.entityId), isNull(comments.deletedAt)))
          .limit(1);
        return rows.length > 0;
      }
      case 'discussion_reply': {
        // Hanya balasan tayang yang boleh di-vote (taken_down /
        // deleted_by_author → 404 VOTE_TARGET_NOT_FOUND).
        const rows = await this.db
          .select({ id: discussionReplies.id })
          .from(discussionReplies)
          .where(
            and(
              eq(discussionReplies.id, target.entityId),
              eq(discussionReplies.status, 'published'),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'discussion': {
        const rows = await this.db
          .select({ id: discussions.id })
          .from(discussions)
          .where(
            and(eq(discussions.id, target.entityId), eq(discussions.status, 'published')),
          )
          .limit(1);
        return rows.length > 0;
      }
case 'pantun':
case 'pantun_reply': {
  // Hanya pantun/balasan tayang yang boleh di-vote (taken_down /
  // deleted_by_author → 404 VOTE_TARGET_NOT_FOUND).
  const table = target.entityType === 'pantun' ? pantuns : pantunReplies;
  const rows = await this.db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, target.entityId), eq(table.status, 'published')))
    .limit(1);
  return rows.length > 0;
}
case 'article': {
  const rows = await this.db
    .select({ id: articles.id })
    .from(articles)
    .where(
      and(
        eq(articles.id, target.entityId),
        eq(articles.status, 'published'),
        sql`${articles.deletedAt} is null`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}
case 'article_comment': {
  const rows = await this.db
    .select({ id: articleComments.id })
    .from(articleComments)
    .where(
      and(
        eq(articleComments.id, target.entityId),
        eq(articleComments.status, 'published'),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
      case 'jinye': {
        const rows = await this.db
          .select({ id: jinye.id })
          .from(jinye)
          .where(and(eq(jinye.id, target.entityId), eq(jinye.status, 'published')))
          .limit(1);
        return rows.length > 0;
      }
      case 'jinye_comment': {
        const rows = await this.db
          .select({ id: jinyeComments.id })
          .from(jinyeComments)
          .where(
            and(
              eq(jinyeComments.id, target.entityId),
              eq(jinyeComments.status, 'published'),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'place_comment': {
        const rows = await this.db
          .select({ id: placeComments.id })
          .from(placeComments)
          .where(
            and(
              eq(placeComments.id, target.entityId),
              eq(placeComments.status, 'published'),
              isNull(placeComments.deletedAt),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'usaha_comment': {
        const rows = await this.db
          .select({ id: usahaComments.id })
          .from(usahaComments)
          .where(
            and(
              eq(usahaComments.id, target.entityId),
              eq(usahaComments.status, 'published'),
              isNull(usahaComments.deletedAt),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'cuisine_comment': {
        const rows = await this.db
          .select({ id: cuisineComments.id })
          .from(cuisineComments)
          .where(
            and(
              eq(cuisineComments.id, target.entityId),
              eq(cuisineComments.status, 'published'),
              isNull(cuisineComments.deletedAt),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'event_comment': {
        const rows = await this.db
          .select({ id: eventComments.id })
          .from(eventComments)
          .where(
            and(
              eq(eventComments.id, target.entityId),
              eq(eventComments.status, 'published'),
              isNull(eventComments.deletedAt),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
      case 'karya_comment': {
        const rows = await this.db
          .select({ id: karyaComments.id })
          .from(karyaComments)
          .where(
            and(
              eq(karyaComments.id, target.entityId),
              eq(karyaComments.status, 'published'),
              isNull(karyaComments.deletedAt),
            ),
          )
          .limit(1);
        return rows.length > 0;
      }
    }
  }

  async toggle(
    userId: string,
    target: VoteTarget,
    value: 1 | -1,
    clientId?: string | null,
  ): Promise<ToggleVoteResult> {
    return this.db.transaction(async (tx) => {
      // Vote searah kedua kali = batal. Hanya hapus baris dengan arah yang
      // SAMA - kalau tidak kena berarti baru / beda arah → upsert di bawah.
      const removed = await tx
        .delete(votes)
        .where(
          and(
            eq(votes.userId, userId),
            eq(votes.entityType, target.entityType),
            eq(votes.entityId, target.entityId),
            eq(votes.value, value),
          ),
        )
        .returning({ id: votes.id });

      let myVote: 1 | -1 | null = null;
      if (removed.length === 0) {
        // 0085: tahu apakah upsert ini = baris BARU (+1 ringkasan) atau
        // ganti arah baris lama (+0) - cek existence sebelum insert.
        const [existing] = await tx
          .select({ id: votes.id })
          .from(votes)
          .where(
            and(
              eq(votes.userId, userId),
              eq(votes.entityType, target.entityType),
              eq(votes.entityId, target.entityId),
            ),
          )
          .limit(1);
        await tx
          .insert(votes)
          .values({
            userId,
            entityType: target.entityType,
            entityId: target.entityId,
            value,
            clientId: clientId ?? null,
          })
          .onConflictDoUpdate({
            target: [votes.userId, votes.entityType, votes.entityId],
            set: {
              value,
              clientId: clientId ?? null,
              updatedAt: new Date(),
            },
          });
        myVote = value;

        // 0101: ringkasan deck - hanya vote makna yang punya baris di
        // meaning_vote_counts; insert baru = +1, ganti arah = net 0.
        if (target.entityType === 'meaning' && !existing) {
          await this.bumpMeaningVoteCount(tx, target.entityId, 1);
        }
      } else if (target.entityType === 'meaning') {
        // batal vote = baris hilang.
        await this.bumpMeaningVoteCount(tx, target.entityId, -1);
      }

      const [row] = await tx
        .select({
          upvotes: sql<number>`sum(case when ${votes.value} = 1 then 1 else 0 end)`.mapWith(Number),
          downvotes: sql<number>`sum(case when ${votes.value} = -1 then 1 else 0 end)`.mapWith(Number),
        })
        .from(votes)
        .where(and(eq(votes.entityType, target.entityType), eq(votes.entityId, target.entityId)));

      // #371 / mobile#423: jaga priority_tier antrean tinjau tetap sync.
      await syncPriorityTiersForVoteTarget(tx, target);

      return { myVote, upvotes: row?.upvotes ?? 0, downvotes: row?.downvotes ?? 0 };
    });
  }

  /**
   * Naik/turunkan `meaning_vote_counts.total` di transaksi yang sama dengan
   * tulis vote. `delta` = perubahan JUMLAH baris vote makna itu.
   */
  private async bumpMeaningVoteCount(
    tx: AppTransaction,
    meaningId: string,
    delta: number,
  ): Promise<void> {
    await tx
      .insert(meaningVoteCounts)
      .values({ meaningId, total: Math.max(delta, 0), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: meaningVoteCounts.meaningId,
        set: {
          // Clamp di 0: penurunan ganda (race admin reset + unvote, atau
          // baris yatim pasca-backfill) tidak boleh membuat total negatif -
          // deck mengurutkan total ASC, nilai negatif akan menyandera kartu
          // di depan antrean selamanya.
          total: sql`max(0, ${meaningVoteCounts.total} + ${delta})`,
          updatedAt: new Date(),
        },
      });
  }

  async countMany(targets: VoteTarget[]): Promise<Map<string, VoteCounts>> {
    const result = new Map<string, VoteCounts>();
    if (targets.length === 0) return result;

    // 52: word:id → agregat makna published + sisa baris legacy entity_type=word
    // (multi-makna yang tidak ikut backfill 0101/0105).
    const wordIds = [...new Set(targets.filter((t) => t.entityType === 'word').map((t) => t.entityId))];
    const otherTargets = targets.filter((t) => t.entityType !== 'word');
    const meaningsByWord = await this.publishedMeaningsByWordIds(wordIds);
    const meaningTargetsFromWords: VoteTarget[] = [];
    for (const list of meaningsByWord.values()) {
      for (const m of list) {
        meaningTargetsFromWords.push({ entityType: 'meaning', entityId: m.id });
      }
    }
    const legacyWordTargets: VoteTarget[] = wordIds.map((id) => ({
      entityType: 'word',
      entityId: id,
    }));

    const queryTargets = [...otherTargets, ...meaningTargetsFromWords, ...legacyWordTargets];
    if (queryTargets.length === 0) return result;

    const rows = await this.db
      .select({
        entityType: votes.entityType,
        entityId: votes.entityId,
        upvotes: sql<number>`sum(case when ${votes.value} = 1 then 1 else 0 end)`.mapWith(Number),
        downvotes: sql<number>`sum(case when ${votes.value} = -1 then 1 else 0 end)`.mapWith(Number),
      })
      .from(votes)
      .where(
        or(
          ...queryTargets.map((t) =>
            and(eq(votes.entityType, t.entityType), eq(votes.entityId, t.entityId)),
          ),
        ),
      )
      .groupBy(votes.entityType, votes.entityId);

    const exact = new Map<string, VoteCounts>();
    for (const row of rows) {
      exact.set(`${row.entityType}:${row.entityId}`, {
        upvotes: row.upvotes,
        downvotes: row.downvotes,
      });
    }

    for (const t of otherTargets) {
      const c = exact.get(`${t.entityType}:${t.entityId}`);
      if (c) result.set(`${t.entityType}:${t.entityId}`, c);
    }

    for (const wordId of wordIds) {
      const list = meaningsByWord.get(wordId) ?? [];
      let upvotes = 0;
      let downvotes = 0;
      for (const m of list) {
        const c = exact.get(`meaning:${m.id}`);
        if (!c) continue;
        upvotes += c.upvotes;
        downvotes += c.downvotes;
      }
      const legacy = exact.get(`word:${wordId}`);
      if (legacy) {
        upvotes += legacy.upvotes;
        downvotes += legacy.downvotes;
      }
      if (upvotes > 0 || downvotes > 0) {
        result.set(`word:${wordId}`, { upvotes, downvotes });
      }
    }

    return result;
  }

  async findUserVotes(userId: string, targets: VoteTarget[]): Promise<Map<string, 1 | -1>> {
    const result = new Map<string, 1 | -1>();
    if (targets.length === 0) return result;

    // 52: word:id → makna pertama bila ada; fallback baris legacy entity_type=word.
    const wordIds = [...new Set(targets.filter((t) => t.entityType === 'word').map((t) => t.entityId))];
    const otherTargets = targets.filter((t) => t.entityType !== 'word');
    const meaningsByWord = await this.publishedMeaningsByWordIds(wordIds);
    const firstMeaningByWord = new Map<string, string>();
    const meaningTargetsFromWords: VoteTarget[] = [];
    for (const [wordId, list] of meaningsByWord) {
      const first = list[0];
      if (!first) continue;
      firstMeaningByWord.set(wordId, first.id);
      meaningTargetsFromWords.push({ entityType: 'meaning', entityId: first.id });
    }
    const legacyWordTargets: VoteTarget[] = wordIds.map((id) => ({
      entityType: 'word',
      entityId: id,
    }));

    const queryTargets = [...otherTargets, ...meaningTargetsFromWords, ...legacyWordTargets];
    if (queryTargets.length === 0) return result;

    const rows = await this.db
      .select({ entityType: votes.entityType, entityId: votes.entityId, value: votes.value })
      .from(votes)
      .where(
        and(
          eq(votes.userId, userId),
          or(
            ...queryTargets.map((t) =>
              and(eq(votes.entityType, t.entityType), eq(votes.entityId, t.entityId)),
            ),
          ),
        ),
      );

    const exact = new Map<string, 1 | -1>();
    for (const row of rows) {
      exact.set(`${row.entityType}:${row.entityId}`, row.value === 1 ? 1 : -1);
    }

    for (const t of otherTargets) {
      const v = exact.get(`${t.entityType}:${t.entityId}`);
      if (v !== undefined) result.set(`${t.entityType}:${t.entityId}`, v);
    }

    for (const wordId of wordIds) {
      const meaningId = firstMeaningByWord.get(wordId);
      const fromMeaning = meaningId ? exact.get(`meaning:${meaningId}`) : undefined;
      const fromLegacy = exact.get(`word:${wordId}`);
      const v = fromMeaning ?? fromLegacy;
      if (v !== undefined) result.set(`word:${wordId}`, v);
    }

    return result;
  }

  /** Makna published per kata, urut order_index lalu id (policy 52). */
  private async publishedMeaningsByWordIds(
    wordIds: string[],
  ): Promise<Map<string, { id: string; wordId: string }[]>> {
    const out = new Map<string, { id: string; wordId: string }[]>();
    if (wordIds.length === 0) return out;

    const rows = await this.db
      .select({ id: meanings.id, wordId: meanings.wordId })
      .from(meanings)
      .where(
        and(
          inArray(meanings.wordId, wordIds),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
        ),
      )
      .orderBy(asc(meanings.orderIndex), asc(meanings.id));

    for (const row of rows) {
      const list = out.get(row.wordId) ?? [];
      list.push(row);
      out.set(row.wordId, list);
    }
    return out;
  }

  async listAdmin(
    filter: AdminVoteListFilter,
    limit: number,
    cursor: AdminVoteCursor | null,
  ): Promise<AdminVoteListResult> {
    const rows = await this.db
      .select({
        id: votes.id,
        userId: votes.userId,
        voterUsername: users.username,
        voterDisplayName: users.displayName,
        voterAvatarUrl: users.avatarUrl,
        voterEmail: users.email,
        entityType: votes.entityType,
        entityId: votes.entityId,
        value: votes.value,
        clientId: votes.clientId,
        createdAt: votes.createdAt,
        updatedAt: votes.updatedAt,
      })
      .from(votes)
      .innerJoin(users, eq(users.id, votes.userId))
      .where(
        and(
          isNull(users.deletedAt),
          filter.entityType ? eq(votes.entityType, filter.entityType) : undefined,
          filter.value !== undefined ? eq(votes.value, filter.value) : undefined,
          filter.targetId ? eq(votes.entityId, filter.targetId) : undefined,
          filter.q
            ? or(
                ilikeCompat(users.username, `%${filter.q}%`),
                ilikeCompat(users.email, `%${filter.q}%`),
              )
            : undefined,
          cursor
            ? lt(sql`(${votes.createdAt}, ${votes.id})`, sql`(${cursor.createdAt}, ${cursor.id})`)
            : undefined,
        ),
      )
      .orderBy(desc(votes.createdAt), desc(votes.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor: string | null = last && hasMore ? encodeAdminCursor({ createdAt: last.createdAt, id: last.id }) : null;

    const items: AdminVoteListItem[] = page.map((row) => ({
      id: row.id,
      userId: row.userId,
      voterUsername: row.voterUsername,
      voterDisplayName: row.voterDisplayName,
      voterAvatarUrl: row.voterAvatarUrl,
      voterEmail: row.voterEmail,
      entityType: row.entityType as VoteTargetType,
      entityId: row.entityId,
      value: row.value === 1 ? 1 : -1,
      clientId: row.clientId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      targetPreview: null,
    }));

    const previewMap = await this.resolveTargetPreviews(
      items.map((i) => ({ entityType: i.entityType, entityId: i.entityId })),
    );
    for (const item of items) {
      item.targetPreview = previewMap.get(voteTargetKey(item)) ?? null;
    }

    return {
      items,
      meta: { limit, nextCursor, hasMore },
    };
  }

  async listVotersByTarget(
    target: VoteTarget,
    limit: number,
    cursor: string | null,
  ): Promise<TargetVotersListResult> {
    // Cursor id saja (ULID time-sortable). Compound created_at gagal di
    // Turso: kolom integer(timestamp) vs Date di sql`` tidak sebanding.
    const rows = await this.db
      .select({
        id: votes.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        value: votes.value,
        createdAt: votes.createdAt,
      })
      .from(votes)
      .innerJoin(users, eq(users.id, votes.userId))
      .where(
        and(
          eq(votes.entityType, target.entityType),
          eq(votes.entityId, target.entityId),
          cursor ? lt(votes.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(votes.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor: string | null = last && hasMore ? last.id : null;

    const items: TargetVoterListItem[] = page.map((row) => {
      const deleted = row.deletedAt != null;
      return {
        id: row.id,
        username: deleted ? null : publicAccountName(row.username, row.deletedAt),
        displayName: publicAccountDisplayName(row.displayName, row.username, row.deletedAt),
        avatarUrl: deleted ? null : row.avatarUrl,
        value: row.value === 1 ? 1 : -1,
        createdAt: row.createdAt,
      };
    });

    return {
      items,
      meta: { limit, nextCursor, hasMore },
    };
  }

  async listVotersByWordId(
    wordId: string,
    filter: WordVotersListFilter,
    limit: number,
    cursor: AdminVoteCursor | null,
  ): Promise<WordVotersListResult | null> {
    const [word] = await this.db
      .select({ id: words.id })
      .from(words)
      .where(and(eq(words.id, wordId), isNull(words.deletedAt)))
      .limit(1);
    if (!word) return null;

    const scopeConds = and(
      eq(votes.entityType, 'meaning'),
      eq(meanings.wordId, wordId),
      isNull(meanings.deletedAt),
      isNull(users.deletedAt),
      filter.meaningId ? eq(meanings.id, filter.meaningId) : undefined,
    );

    const [countsRow] = await this.db
      .select({
        upvotes: sql<number>`coalesce(sum(case when ${votes.value} = 1 then 1 else 0 end), 0)`.mapWith(
          Number,
        ),
        downvotes: sql<number>`coalesce(sum(case when ${votes.value} = -1 then 1 else 0 end), 0)`.mapWith(
          Number,
        ),
      })
      .from(votes)
      .innerJoin(meanings, eq(meanings.id, votes.entityId))
      .innerJoin(users, eq(users.id, votes.userId))
      .where(scopeConds);

    const rows = await this.db
      .select({
        id: votes.id,
        userId: votes.userId,
        voterUsername: users.username,
        voterDisplayName: users.displayName,
        voterAvatarUrl: users.avatarUrl,
        voterEmail: users.email,
        meaningId: meanings.id,
        meaningDefinition: meanings.definition,
        value: votes.value,
        createdAt: votes.createdAt,
      })
      .from(votes)
      .innerJoin(meanings, eq(meanings.id, votes.entityId))
      .innerJoin(users, eq(users.id, votes.userId))
      .where(
        and(
          scopeConds,
          filter.value !== undefined ? eq(votes.value, filter.value) : undefined,
          cursor
            ? lt(sql`(${votes.createdAt}, ${votes.id})`, sql`(${cursor.createdAt}, ${cursor.id})`)
            : undefined,
        ),
      )
      .orderBy(desc(votes.createdAt), desc(votes.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor: string | null =
      last && hasMore ? encodeAdminCursor({ createdAt: last.createdAt, id: last.id }) : null;

    return {
      items: page.map((row) => ({
        id: row.id,
        userId: row.userId,
        voterUsername: row.voterUsername,
        voterDisplayName: row.voterDisplayName,
        voterAvatarUrl: row.voterAvatarUrl,
        voterEmail: row.voterEmail,
        meaningId: row.meaningId,
        meaningPreview: clipPreview(row.meaningDefinition),
        value: row.value === 1 ? 1 : -1,
        createdAt: row.createdAt,
      })),
      meta: {
        limit,
        nextCursor,
        hasMore,
        upvotes: countsRow?.upvotes ?? 0,
        downvotes: countsRow?.downvotes ?? 0,
      },
    };
  }

  async deleteById(id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ entityType: votes.entityType, entityId: votes.entityId })
        .from(votes)
        .where(eq(votes.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('VOTE_NOT_FOUND', 'Vote tidak ditemukan');
      await tx.delete(votes).where(eq(votes.id, id));
      if (row.entityType === 'meaning') {
        await this.bumpMeaningVoteCount(tx, row.entityId, -1);
      }
      await syncPriorityTiersForVoteTarget(tx, {
        entityType: row.entityType,
        entityId: row.entityId,
      });
    });
  }

  async resetTarget(target: VoteTarget): Promise<number> {
    return this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(votes)
        .where(and(eq(votes.entityType, target.entityType), eq(votes.entityId, target.entityId)))
        .returning({ id: votes.id });
      if (target.entityType === 'meaning' && removed.length > 0) {
        await this.bumpMeaningVoteCount(tx, target.entityId, -removed.length);
      }
      await syncPriorityTiersForVoteTarget(tx, target);
      return removed.length;
    });
  }

  async resetByClientId(clientId: string): Promise<number> {
    return this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(votes)
        .where(eq(votes.clientId, clientId))
        .returning({ entityType: votes.entityType, entityId: votes.entityId });
      // Kelompokkan makna terdampak lalu kurangi totalnya masing-masing.
      const byMeaning = new Map<string, number>();
      for (const r of removed) {
        if (r.entityType !== 'meaning') continue;
        byMeaning.set(r.entityId, (byMeaning.get(r.entityId) ?? 0) + 1);
      }
      for (const [meaningId, n] of byMeaning) {
        await this.bumpMeaningVoteCount(tx, meaningId, -n);
      }
      const seen = new Set<string>();
      for (const r of removed) {
        const key = `${r.entityType}:${r.entityId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await syncPriorityTiersForVoteTarget(tx, {
          entityType: r.entityType,
          entityId: r.entityId,
        });
      }
      return removed.length;
    });
  }

  async getTopTargets(entityType: VoteTargetType, limit: number): Promise<AdminTopVoteTarget[]> {
    // ponytail: order by expression, not alias - drizzle select keys aren't SQL AS aliases
    const netExpr = sql<number>`coalesce(sum(${votes.value}), 0)`.mapWith(Number);
    const rows = await this.db
      .select({
        entityType: votes.entityType,
        entityId: votes.entityId,
        upvotes: sql<number>`sum(case when ${votes.value} = 1 then 1 else 0 end)`.mapWith(Number),
        downvotes: sql<number>`sum(case when ${votes.value} = -1 then 1 else 0 end)`.mapWith(Number),
        net: netExpr,
      })
      .from(votes)
      .where(eq(votes.entityType, entityType))
      .groupBy(votes.entityType, votes.entityId)
      .orderBy(desc(netExpr))
      .limit(limit);

    const previewMap = await this.resolveTargetPreviews(
      rows.map((r) => ({
        entityType: r.entityType as VoteTargetType,
        entityId: r.entityId,
      })),
    );

    return rows.map((r) => ({
      entityType: r.entityType as VoteTargetType,
      entityId: r.entityId,
      upvotes: r.upvotes,
      downvotes: r.downvotes,
      net: r.net,
      targetPreview:
        previewMap.get(voteTargetKey({ entityType: r.entityType as VoteTargetType, entityId: r.entityId })) ??
        null,
    }));
  }

  async resolveWordOwnerForVoteTarget(
    target: VoteTarget,
  ): Promise<{ wordId: string; lemma: string; ownerUserId: string | null } | null> {
    if (
    target.entityType === 'discussion' ||
    target.entityType === 'discussion_reply' ||
    target.entityType === 'pantun' ||
    target.entityType === 'pantun_reply' ||
    target.entityType === 'article' ||
    target.entityType === 'article_comment' ||
    target.entityType === 'jinye' ||
    target.entityType === 'jinye_comment' ||
    target.entityType === 'place_comment' ||
    target.entityType === 'usaha_comment' ||
    target.entityType === 'cuisine_comment' ||
    target.entityType === 'event_comment' ||
    target.entityType === 'karya_comment'
    ) {
      return null;
    }

    const map = await this.resolveParentWords([
      { entityType: target.entityType, entityId: target.entityId },
    ]);
    const parent = map.get(voteTargetKey(target));
    if (!parent) return null;

    const [row] = await this.db
      .select({ createdBy: words.createdBy, lemma: words.lemma })
      .from(words)
      .where(and(eq(words.id, parent.id), isNull(words.deletedAt)))
      .limit(1);
    if (!row) return null;

    return {
      wordId: parent.id,
      lemma: row.lemma,
      ownerUserId: row.createdBy,
    };
  }

  /**
   * Compat ≤ v0.4.0 (52): id = meaning published → pakai itu; selain itu
   * word id → makna published pertama (order_index ASC, id ASC).
   */
  async resolveLegacyWordVoteTarget(
    id: string,
  ): Promise<{ meaningId: string; wordId: string } | null> {
    const [asMeaning] = await this.db
      .select({ id: meanings.id, wordId: meanings.wordId })
      .from(meanings)
      .where(
        and(
          eq(meanings.id, id),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
        ),
      )
      .limit(1);
    if (asMeaning) {
      return { meaningId: asMeaning.id, wordId: asMeaning.wordId };
    }

    const [firstForWord] = await this.db
      .select({ id: meanings.id, wordId: meanings.wordId })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, id),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
        ),
      )
      .orderBy(asc(meanings.orderIndex), asc(meanings.id))
      .limit(1);
    if (firstForWord) {
      return { meaningId: firstForWord.id, wordId: firstForWord.wordId };
    }
    return null;
  }

  async listByUser(userId: string, opts: VoteHistoryListOptions): Promise<VoteHistoryListResult> {
    // Filter community_status / q lemma hanya untuk target makna (Periksa Kata).
    const communityStatus = opts.communityStatus;
    const q = opts.q?.trim() || undefined;

    let rows: {
      id: string;
      entityType: string;
      entityId: string;
      value: number;
      createdAt: Date;
    }[];

    if (communityStatus || q) {
      // JOIN meanings + words; status diturunkan di SQL.
      const statusClause = !communityStatus
        ? undefined
        : communityStatus === 'rejected'
          ? or(eq(meanings.status, 'rejected'), eq(words.status, 'rejected'))
          : communityStatus === 'verified'
            ? and(
                eq(meanings.status, 'published'),
                eq(meanings.isVerified, true),
                ne(words.status, 'rejected'),
              )
            : and(
                eq(meanings.status, 'published'),
                eq(meanings.isVerified, false),
                eq(words.status, 'published'),
              );

      rows = await this.db
        .select({
          id: votes.id,
          entityType: votes.entityType,
          entityId: votes.entityId,
          value: votes.value,
          createdAt: votes.createdAt,
        })
        .from(votes)
        .innerJoin(meanings, eq(meanings.id, votes.entityId))
        .innerJoin(words, eq(words.id, meanings.wordId))
        .where(
          and(
            eq(votes.userId, userId),
            eq(votes.entityType, 'meaning'),
            opts.value !== undefined ? eq(votes.value, opts.value) : undefined,
            opts.cursor ? lt(votes.id, opts.cursor) : undefined,
            statusClause,
            q ? ilikeCompat(words.lemma, `%${q}%`) : undefined,
          ),
        )
        .orderBy(desc(votes.id))
        .limit(opts.limit + 1);
    } else {
      rows = await this.db
        .select({
          id: votes.id,
          entityType: votes.entityType,
          entityId: votes.entityId,
          value: votes.value,
          createdAt: votes.createdAt,
        })
        .from(votes)
        .where(
          and(
            eq(votes.userId, userId),
            opts.targetType ? eq(votes.entityType, opts.targetType) : undefined,
            opts.value !== undefined ? eq(votes.value, opts.value) : undefined,
            opts.cursor ? lt(votes.id, opts.cursor) : undefined,
          ),
        )
        .orderBy(desc(votes.id))
        .limit(opts.limit + 1);
    }

    const hasMore = rows.length > opts.limit;
    const page = hasMore ? rows.slice(0, opts.limit) : rows;
    const wordMap = await this.resolveParentWords(
      page.map((row) => ({
        entityType: row.entityType as VoteTargetType,
        entityId: row.entityId,
      })),
    );

    const meaningIds = page
      .filter((row) => row.entityType === 'meaning')
      .map((row) => row.entityId);
    const communityMap = await this.resolveMeaningCommunityStatus(meaningIds);

    const countMap = await this.countMany(
      page.map((row) => ({
        entityType: row.entityType as VoteTargetType,
        entityId: row.entityId,
      })),
    );

    const textMap = await this.resolveMeaningCardTexts(meaningIds);

    const items: VoteHistoryItem[] = page.map((row) => {
      const target = { entityType: row.entityType as VoteTargetType, entityId: row.entityId };
      const counts = countMap.get(voteTargetKey(target));
      const texts =
        target.entityType === 'meaning' ? textMap.get(target.entityId) : undefined;
      return {
        id: row.id,
        entityType: target.entityType,
        entityId: target.entityId,
        value: row.value === 1 ? 1 : -1,
        votedAt: row.createdAt,
        word: wordMap.get(voteTargetKey(target)) ?? null,
        communityStatus:
          target.entityType === 'meaning'
            ? (communityMap.get(target.entityId) ?? null)
            : null,
        upvotes: counts?.upvotes ?? 0,
        downvotes: counts?.downvotes ?? 0,
        definition: texts?.definition ?? null,
        translation: texts?.translation ?? null,
        contributorUsername: texts?.contributorUsername ?? null,
        contributorDisplayName: texts?.contributorDisplayName ?? null,
      };
    });

    const last = page[page.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? last.id : null,
      hasMore,
    };
  }


  /**
   * Definisi + terjemahan ringkas untuk kartu riwayat Periksa Kata.
   * Satu query batch (meanings LEFT JOIN translations) - hemat subrequest.
   */
  private async resolveMeaningCardTexts(
    meaningIds: string[],
  ): Promise<
    Map<
      string,
      {
        definition: string | null;
        translation: string | null;
        contributorUsername: string | null;
        contributorDisplayName: string | null;
      }
    >
  > {
    const out = new Map<
      string,
      {
        definition: string | null;
        translation: string | null;
        contributorUsername: string | null;
        contributorDisplayName: string | null;
      }
    >();
    const ids = [...new Set(meaningIds)];
    if (ids.length === 0) return out;

    const rows = await this.db
      .select({
        id: meanings.id,
        definition: meanings.definition,
        isHaveDefinition: meanings.isHaveDefinition,
        translationText: meaningTranslations.translationText,
        ...meaningProposerSelectSql(),      })
      .from(meanings)
      .leftJoin(
        meaningTranslations,
        and(
          eq(meaningTranslations.meaningId, meanings.id),
          isNull(meaningTranslations.deletedAt),
          ne(meaningTranslations.translationText, '-'),
        ),
      )
      .where(inArray(meanings.id, ids))
      .orderBy(asc(meanings.id), asc(meaningTranslations.id));

    for (const r of rows) {
      const definitionText = r.definition.trim();
      const definition =
        r.isHaveDefinition && !isPlaceholderMeaningText(definitionText)
          ? definitionText
          : null;
      const translationText = r.translationText?.trim() ?? '';
      const translation =
        translationText && !isPlaceholderMeaningText(translationText)
          ? translationText
          : null;
      const current = out.get(r.id);
      if (!current) {
        out.set(r.id, {
          definition,
          translation,
          ...mapMeaningProposerFields({
            proposerGuest: r.proposerGuest,
            proposerUsername: r.proposerUsername,
            proposerDisplayName: r.proposerDisplayName,
            proposerDeletedAt: r.proposerDeletedAt,
          }),
        });
      } else if (!current.translation && translation) {
        current.translation = translation;
      }
    }
    return out;
  }

  /** Status komunitas baca-waktu untuk makna (pending / verified / rejected). */
  private async resolveMeaningCommunityStatus(
    meaningIds: string[],
  ): Promise<Map<string, 'pending' | 'verified' | 'rejected'>> {
    const out = new Map<string, 'pending' | 'verified' | 'rejected'>();
    const ids = [...new Set(meaningIds)];
    if (ids.length === 0) return out;
    const rows = await this.db
      .select({
        id: meanings.id,
        meaningStatus: meanings.status,
        isVerified: meanings.isVerified,
        wordStatus: words.status,
      })
      .from(meanings)
      .innerJoin(words, eq(words.id, meanings.wordId))
      .where(inArray(meanings.id, ids));
    for (const row of rows) {
      if (row.meaningStatus === 'rejected' || row.wordStatus === 'rejected') {
        out.set(row.id, 'rejected');
      } else if (row.isVerified) {
        out.set(row.id, 'verified');
      } else {
        out.set(row.id, 'pending');
      }
    }
    return out;
  }

  /**
   * Batch kata induk per jenis target. Satu query per jenis, lalu satu
   * query words. Kata soft-delete atau parent hilang tidak masuk map
   * (pemanggil mengisi `word: null` tanpa membuang baris vote).
   */
  private async resolveParentWords(
    targets: { entityType: VoteTargetType; entityId: string }[],
  ): Promise<Map<string, VoteHistoryWord>> {
    const out = new Map<string, VoteHistoryWord>();
    if (targets.length === 0) return out;

    const idsByType = new Map<VoteTargetType, string[]>();
    for (const target of targets) {
      const list = idsByType.get(target.entityType) ?? [];
      list.push(target.entityId);
      idsByType.set(target.entityType, list);
    }

    const wordIdByTarget = new Map<string, string>();

    const directWordIds = [...new Set(idsByType.get('word') ?? [])];
    for (const id of directWordIds) {
      wordIdByTarget.set(voteTargetKey({ entityType: 'word', entityId: id }), id);
    }

    const meaningIds = [...new Set(idsByType.get('meaning') ?? [])];
    const exampleIds = [...new Set(idsByType.get('example') ?? [])];
    const pronunciationIds = [...new Set(idsByType.get('pronunciation') ?? [])];
    const imageIds = [...new Set(idsByType.get('word_image') ?? [])];
    const commentIds = [...new Set(idsByType.get('comment') ?? [])];

    const [meaningRows, exampleRows, pronunciationRows, imageRows, commentRows] = await Promise.all([
      meaningIds.length > 0
        ? this.db
            .select({ id: meanings.id, wordId: meanings.wordId })
            .from(meanings)
            .where(inArray(meanings.id, meaningIds))
        : Promise.resolve([]),
      exampleIds.length > 0
        ? this.db
            .select({ id: examples.id, meaningId: examples.meaningId })
            .from(examples)
            .where(inArray(examples.id, exampleIds))
        : Promise.resolve([]),
      pronunciationIds.length > 0
        ? this.db
            .select({ id: pronunciations.id, wordId: pronunciations.wordId })
            .from(pronunciations)
            .where(inArray(pronunciations.id, pronunciationIds))
        : Promise.resolve([]),
      imageIds.length > 0
        ? this.db
            .select({ id: wordImages.id, wordId: wordImages.wordId })
            .from(wordImages)
            .where(inArray(wordImages.id, imageIds))
        : Promise.resolve([]),
      commentIds.length > 0
        ? this.db
            .select({ id: comments.id, wordId: comments.wordId })
            .from(comments)
            .where(inArray(comments.id, commentIds))
        : Promise.resolve([]),
    ]);

    for (const row of meaningRows) {
      wordIdByTarget.set(voteTargetKey({ entityType: 'meaning', entityId: row.id }), row.wordId);
    }
    for (const row of pronunciationRows) {
      wordIdByTarget.set(voteTargetKey({ entityType: 'pronunciation', entityId: row.id }), row.wordId);
    }
    for (const row of imageRows) {
      wordIdByTarget.set(voteTargetKey({ entityType: 'word_image', entityId: row.id }), row.wordId);
    }
    for (const row of commentRows) {
      wordIdByTarget.set(voteTargetKey({ entityType: 'comment', entityId: row.id }), row.wordId);
    }

    if (exampleRows.length > 0) {
      const parentMeaningIds = [...new Set(exampleRows.map((row) => row.meaningId))];
      const parentMeanings = await this.db
        .select({ id: meanings.id, wordId: meanings.wordId })
        .from(meanings)
        .where(inArray(meanings.id, parentMeaningIds));
      const wordByMeaning = new Map(parentMeanings.map((row) => [row.id, row.wordId]));
      for (const row of exampleRows) {
        const wordId = wordByMeaning.get(row.meaningId);
        if (wordId) {
          wordIdByTarget.set(voteTargetKey({ entityType: 'example', entityId: row.id }), wordId);
        }
      }
    }

    const parentWordIds = [...new Set(wordIdByTarget.values())];
    if (parentWordIds.length === 0) return out;

    const wordRows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        wordType: words.wordType,
        isVerified: words.isVerified,
      })
      .from(words)
      .where(and(inArray(words.id, parentWordIds), isNull(words.deletedAt)));

    const summaryById = new Map<string, VoteHistoryWord>(
      wordRows.map((row) => [
        row.id,
        { id: row.id, lemma: row.lemma, wordType: row.wordType, isVerified: row.isVerified },
      ]),
    );

    for (const [key, wordId] of wordIdByTarget) {
      const summary = summaryById.get(wordId);
      if (summary) out.set(key, summary);
    }
    return out;
  }

  /**
   * Batch label target untuk panel admin (hindari N+1). Komentar → body;
   * word → lemma; meaning → lemma + definisi/padanan (bukan placeholder "-");
   * example → source_sentence; pronunciation → value IPA;
   * word_image → alt_text / url singkat.
   */
  private async resolveTargetPreviews(
    targets: { entityType: VoteTargetType; entityId: string }[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (targets.length === 0) return out;

    const idsByType = new Map<VoteTargetType, string[]>();
    for (const t of targets) {
      const list = idsByType.get(t.entityType) ?? [];
      list.push(t.entityId);
      idsByType.set(t.entityType, list);
    }

    const jobs: Promise<void>[] = [];

    const commentIds = [...new Set(idsByType.get('comment') ?? [])];
    if (commentIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: comments.id, body: comments.body })
          .from(comments)
          .where(inArray(comments.id, commentIds))
          .then((rows) => {
            for (const r of rows) out.set(voteTargetKey({ entityType: 'comment', entityId: r.id }), clipPreview(r.body));
          }),
      );
    }

    const wordIds = [...new Set(idsByType.get('word') ?? [])];
    if (wordIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: words.id, lemma: words.lemma })
          .from(words)
          .where(inArray(words.id, wordIds))
          .then((rows) => {
            for (const r of rows) out.set(voteTargetKey({ entityType: 'word', entityId: r.id }), clipPreview(r.lemma));
          }),
      );
    }

    const meaningIds = [...new Set(idsByType.get('meaning') ?? [])];
    if (meaningIds.length > 0) {
      jobs.push(
        this.db
          .select({
            id: meanings.id,
            definition: meanings.definition,
            lemma: words.lemma,
            translationText: meaningTranslations.translationText,
          })
          .from(meanings)
          .leftJoin(words, eq(words.id, meanings.wordId))
          .leftJoin(
            meaningTranslations,
            and(
              eq(meaningTranslations.meaningId, meanings.id),
              isNull(meaningTranslations.deletedAt),
            ),
          )
          .where(inArray(meanings.id, meaningIds))
          .orderBy(asc(meanings.id), asc(meaningTranslations.id))
          .then((rows) => {
            const byId = new Map<
              string,
              { lemma: string | null; definition: string; translation: string | null }
            >();
            for (const r of rows) {
              const translation =
                r.translationText && !isPlaceholderMeaningText(r.translationText)
                  ? r.translationText
                  : null;
              const current = byId.get(r.id);
              if (!current) {
                byId.set(r.id, {
                  lemma: r.lemma,
                  definition: r.definition,
                  translation,
                });
              } else if (!current.translation && translation) {
                current.translation = translation;
              }
            }
            for (const [id, row] of byId) {
              const preview = meaningVotePreview(row.lemma, row.definition, row.translation);
              if (preview) {
                out.set(voteTargetKey({ entityType: 'meaning', entityId: id }), preview);
              }
            }
          }),
      );
    }

    const exampleIds = [...new Set(idsByType.get('example') ?? [])];
    if (exampleIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: examples.id, sourceSentence: examples.sourceSentence })
          .from(examples)
          .where(inArray(examples.id, exampleIds))
          .then((rows) => {
            for (const r of rows)
              out.set(
                voteTargetKey({ entityType: 'example', entityId: r.id }),
                clipPreview(r.sourceSentence),
              );
          }),
      );
    }

    const pronunciationIds = [...new Set(idsByType.get('pronunciation') ?? [])];
    if (pronunciationIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: pronunciations.id, value: pronunciations.value })
          .from(pronunciations)
          .where(inArray(pronunciations.id, pronunciationIds))
          .then((rows) => {
            for (const r of rows)
              out.set(voteTargetKey({ entityType: 'pronunciation', entityId: r.id }), clipPreview(r.value));
          }),
      );
    }

    const imageIds = [...new Set(idsByType.get('word_image') ?? [])];
    if (imageIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: wordImages.id, altText: wordImages.altText, url: wordImages.url })
          .from(wordImages)
          .where(inArray(wordImages.id, imageIds))
          .then((rows) => {
            for (const r of rows) {
              const label = r.altText?.trim() || r.url;
              out.set(voteTargetKey({ entityType: 'word_image', entityId: r.id }), clipPreview(label));
            }
          }),
      );
    }

    const replyIds = [...new Set(idsByType.get('discussion_reply') ?? [])];
    if (replyIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: discussionReplies.id, body: discussionReplies.body })
          .from(discussionReplies)
          .where(inArray(discussionReplies.id, replyIds))
          .then((rows) => {
            for (const r of rows) {
              out.set(
                voteTargetKey({ entityType: 'discussion_reply', entityId: r.id }),
                clipPreview(r.body),
              );
            }
          }),
      );
    }

    const discussionIds = [...new Set(idsByType.get('discussion') ?? [])];
    if (discussionIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: discussions.id, body: discussions.body })
          .from(discussions)
          .where(inArray(discussions.id, discussionIds))
          .then((rows) => {
            for (const r of rows) {
              out.set(
                voteTargetKey({ entityType: 'discussion', entityId: r.id }),
                clipPreview(r.body?.trim() || 'Pertanyaan diskusi'),
              );
            }
          }),
      );
    }

    // Pantun: preview = baris pertama (baris pantun disimpan JSON).
    const pantunIds = [...new Set(idsByType.get('pantun') ?? [])];
    if (pantunIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: pantuns.id, lines: pantuns.lines })
          .from(pantuns)
          .where(inArray(pantuns.id, pantunIds))
          .then((rows) => {
            for (const r of rows) {
              out.set(
                voteTargetKey({ entityType: 'pantun', entityId: r.id }),
                clipPreview(firstPantunLine(r.lines) ?? 'Pantun'),
              );
            }
          }),
      );
    }

    const pantunReplyIds = [...new Set(idsByType.get('pantun_reply') ?? [])];
    if (pantunReplyIds.length > 0) {
      jobs.push(
        this.db
          .select({ id: pantunReplies.id, lines: pantunReplies.lines })
          .from(pantunReplies)
          .where(inArray(pantunReplies.id, pantunReplyIds))
          .then((rows) => {
            for (const r of rows) {
              out.set(
                voteTargetKey({ entityType: 'pantun_reply', entityId: r.id }),
          clipPreview(firstPantunLine(r.lines) ?? 'Balasan pantun'),
        );
      }
    }),
  );
}

// Artikel: preview = judul (clip 120 char).
const articleIds = [...new Set(idsByType.get('article') ?? [])];
if (articleIds.length > 0) {
  jobs.push(
    this.db
      .select({ id: articles.id, title: articles.title })
      .from(articles)
      .where(inArray(articles.id, articleIds))
      .then((rows) => {
        for (const r of rows) {
          out.set(
            voteTargetKey({ entityType: 'article', entityId: r.id }),
            clipPreview(r.title?.trim() || 'Artikel'),
          );
        }
      }),
  );
}

// Komentar artikel: preview = body.
const articleCommentIds = [...new Set(idsByType.get('article_comment') ?? [])];
if (articleCommentIds.length > 0) {
  jobs.push(
    this.db
      .select({ id: articleComments.id, body: articleComments.body })
      .from(articleComments)
      .where(inArray(articleComments.id, articleCommentIds))
      .then((rows) => {
        for (const r of rows) {
          out.set(
            voteTargetKey({ entityType: 'article_comment', entityId: r.id }),
            clipPreview(r.body?.trim() || 'Komentar artikel'),
          );
        }
      }),
  );
}

    await Promise.all(jobs);
    return out;
  }

  /**
   * Antrean deck per MAKNA (0101): published + feed-safe + user belum vote
   * dan belum skip. Urut totalVotes ASC, approvedAt ASC, meaningId ASC.
   */
  async listDeckMeanings(userId: string, opts: VoteDeckListOptions): Promise<VoteDeckListResult> {
    return this.listDeckMeaningsInternal(userId, opts, {
      meaningVerified: true,
      requireWordVerified: true,
    });
  }

  async listCheckDeckMeanings(
    userId: string,
    opts: VoteDeckListOptions,
  ): Promise<VoteDeckListResult> {
    return this.listDeckMeaningsInternal(userId, opts, {
      meaningVerified: false,
      requireWordVerified: false,
      orderTotalVotesDesc: true,
    });
  }

  /**
   * Inti query deck / check-deck. Beda filter `is_verified` dan urutan check-deck.
   * Check-deck: makna belum verified (Periksa Kata); deck: sudah verified.
   */
  private async listDeckMeaningsInternal(
    userId: string,
    opts: VoteDeckListOptions,
    trust: {
      meaningVerified: boolean;
      requireWordVerified: boolean;
      /** Periksa Kata: makna yang sudah punya voting di depan. */
      orderTotalVotesDesc?: boolean;
    },
  ): Promise<VoteDeckListResult> {
    const approvedAtExpr = sql`COALESCE(${words.verifiedAt}, ${words.createdAt})`;
    // 0101: total dari tabel ringkasan makna - bukan COUNT(*) correlated.
    const totalVotesExpr = sql<number>`coalesce(${meaningVoteCounts.total}, 0)`.mapWith(Number);

    const feedSafe = feedSafeUsageLabelsSql();

    const userNotVoted = notExists(
      this.db
        .select({ id: votes.id })
        .from(votes)
        .where(
          and(
            eq(votes.userId, userId),
            eq(votes.entityType, 'meaning'),
            eq(votes.entityId, meanings.id),
          ),
        ),
    );

    const userNotSkipped = notExists(
      this.db
        .select({ id: userSkips.id })
        .from(userSkips)
        .where(
          and(
            eq(userSkips.userId, userId),
            eq(userSkips.targetType, 'meaning'),
            eq(userSkips.targetId, meanings.id),
          ),
        ),
    );

    const votesDesc = trust.orderTotalVotesDesc === true;

    let cursorClause;
    if (opts.cursor) {
      const epoch = Math.floor(opts.cursor.approvedAt.getTime() / 1000);
      const cursorOp = votesDesc ? sql`<` : sql`>`;
      cursorClause = sql`(
        ${totalVotesExpr},
        ${approvedAtExpr},
        ${meanings.id}
      ) ${cursorOp} (
        ${opts.cursor.totalVotes},
        ${epoch},
        ${opts.cursor.id}
      )`;
    }

    const rows = await this.db
      .select({
        id: meanings.id,
        wordId: meanings.wordId,
        // Posisi 1-based antar makna PUBLISHED kata ini, plus totalnya.
        // `meanings.order_index` mentah tidak bisa dipakai langsung: jalur
        // tulis campur 0-based (`existingMeanings.length`) dan 1-based
        // (validator create `min(1)`), jadi "Makna ke-N" bisa salah.
        // Keduanya scalar subquery ber-index - tetap SATU query.
        orderIndex: sql<number>`(
          1 + (
            select count(*) from ${meanings} m3
            where m3.word_id = ${meanings.wordId}
              and m3.deleted_at is null
              and m3.status = 'published'
              and (
                m3.order_index < ${meanings.orderIndex}
                or (m3.order_index = ${meanings.orderIndex} and m3.id < ${meanings.id})
              )
          )
        )`.mapWith(Number),
        meaningCount: sql<number>`(
          select count(*) from ${meanings} m2
          where m2.word_id = ${meanings.wordId}
            and m2.deleted_at is null
            and m2.status = 'published'
        )`.mapWith(Number),
        definition: meanings.definition,
        isHaveDefinition: meanings.isHaveDefinition,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        usageLabels: words.usageLabels,
        // Trust per makna (bukan rollup lemma) - check-deck butuh false.
        isVerified: meanings.isVerified,
        status: words.status,
        verifiedAt: words.verifiedAt,
        createdAt: words.createdAt,
        // Kelas kata milik MAKNA (bukan kata) - chip kartu deck.
        wcId: wordClasses.id,
        wcCode: wordClasses.code,
        wcName: wordClasses.name,
        wcAlias: wordClasses.alias,
        // Pelafalan kata (bukan makna): scalar subquery - tetap 1 query.
        pronunciationValue: sql<string | null>`(
          select ${pronunciations.value} from ${pronunciations}
          where ${pronunciations.wordId} = ${words.id}
            and ${pronunciations.deletedAt} is null
            and ${pronunciations.status} = 'published'
          order by ${pronunciations.id}
          limit 1
        )`,
        hasAudio: sql<number>`(
          select exists(
            select 1 from ${wordAudios}
            where ${wordAudios.wordId} = ${words.id}
              and ${wordAudios.deletedAt} is null
              and ${wordAudios.exampleId} is null
              and ${wordAudios.status} = 'published'
          )
        )`.mapWith(Number),
        ...meaningProposerSelectSql(),
        totalVotes: totalVotesExpr,
      })
      .from(meanings)
      .innerJoin(words, eq(meanings.wordId, words.id))
      .innerJoin(languages, eq(words.languageId, languages.id))
      .leftJoin(meaningVoteCounts, eq(meaningVoteCounts.meaningId, meanings.id))
      .leftJoin(
        wordClasses,
        and(eq(wordClasses.id, meanings.wordClassId), isNull(wordClasses.deletedAt)),
      )
      .where(
        and(
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
          eq(meanings.isVerified, trust.meaningVerified),
          isNull(words.deletedAt),
          eq(words.status, 'published'),
          trust.requireWordVerified ? eq(words.isVerified, true) : undefined,
          feedSafe,
          userNotVoted,
          userNotSkipped,
          cursorClause,
          opts.q
            ? or(
                ilikeCompat(words.lemma, `%${opts.q}%`),
                ilikeCompat(meanings.definition, `%${opts.q}%`),
              )
            : undefined,
        ),
      )
      .orderBy(
        ...(votesDesc
          ? [desc(totalVotesExpr), desc(approvedAtExpr), desc(meanings.id)]
          : [asc(totalVotesExpr), asc(approvedAtExpr), asc(meanings.id)]),
      )
      .limit(opts.limit + 1);

    const hasMore = rows.length > opts.limit;
    const pageRows = hasMore ? rows.slice(0, opts.limit) : rows;

    // usage_labels is typed UsageLabel[] by the schema. A predicate `x is string`
    // is illegal there: predicates may only narrow, and string is wider than
    // the closed union. Widen to unknown so the JSON guard can drop non-strings.
    const page: VoteDeckMeaning[] = pageRows.map((r) => ({
      id: r.id,
      wordId: r.wordId,
      orderIndex: r.orderIndex,
      meaningCount: r.meaningCount,
      wordClass: r.wcId
        ? { id: r.wcId, code: r.wcCode ?? '', name: r.wcName ?? '', alias: r.wcAlias ?? null }
        : null,
      pronunciationValue: r.pronunciationValue?.trim() || null,
      hasAudio: r.hasAudio === 1,
      definition: null,
      translation: null,
      sense: null,
      lemma: r.lemma,
      languageId: r.languageId,
      languageCode: r.languageCode,
      wordType: r.wordType,
      usageLabels: (Array.isArray(r.usageLabels)
        ? (r.usageLabels as unknown[]).filter((x): x is string => typeof x === 'string')
        : []) as string[],
      status: r.status,
      isVerified: r.isVerified,
      approvedAt: (r.verifiedAt ?? r.createdAt) as Date,
      upvotes: 0,
      downvotes: 0,
      totalVotes: r.totalVotes,
      ...mapMeaningProposerFields({
        proposerGuest: r.proposerGuest,
        proposerUsername: r.proposerUsername,
        proposerDisplayName: r.proposerDisplayName,
        proposerDeletedAt: r.proposerDeletedAt,
      }),
    }));

    // Sense kartu: definisi makna ITU dari row utama (tanpa query tambahan).
    const byId = new Map(page.map((p) => [p.id, p]));
    for (const r of pageRows) {
      const item = byId.get(r.id);
      if (!item) continue;
      const definition = r.definition.trim();
      item.definition =
        r.isHaveDefinition && !isPlaceholderMeaningText(definition) ? definition : null;
    }

    // Terjemahan makna (untuk baris terpisah di kartu). Satu query batch
    // untuk seluruh halaman - tetap dalam budget 3 subrequest.
    const translationRows = await this.db
      .select({
        meaningId: meaningTranslations.meaningId,
        translationText: meaningTranslations.translationText,
      })
      .from(meaningTranslations)
      .where(
        and(
          inArray(
            meaningTranslations.meaningId,
            page.map((p) => p.id),
          ),
          isNull(meaningTranslations.deletedAt),
          ne(meaningTranslations.translationText, '-'),
        ),
      )
      .orderBy(asc(meaningTranslations.id));

    const textByMeaning = new Map<string, string>();
    for (const row of translationRows) {
      const text = row.translationText.trim();
      if (!text || textByMeaning.has(row.meaningId)) continue;
      textByMeaning.set(row.meaningId, text);
    }
    for (const item of page) {
      const translation = textByMeaning.get(item.id) ?? null;
      item.translation = translation;
      // Kompat klien lama: sense = definisi, fallback terjemahan.
      item.sense = item.definition ?? translation;
    }

    await this.attachDeckCounts(page);

    // Cursor dihitung dari urutan keyset asli SEBELUM diacak - kalau tidak,
    // halaman berikutnya bisa lompat/duplikat. Sumber nilai = item page
    // (sudah lewat attachDeckCounts), bukan row mentah, agar keyset sama
    // persis dengan yang dipakai query sebelumnya.
    const last = pageRows.length > 0 ? page[page.length - 1] : undefined;
    const items = opts.randomize
      ? seededShuffle(page, `${userId}:${opts.cursor?.id ?? 'first'}`)
      : page;
    return {
      items,
      nextCursor:
        hasMore && last
          ? encodeVoteDeckCursor({
              totalVotes: last.totalVotes,
              approvedAt: last.approvedAt,
              id: last.id,
            })
          : null,
      hasMore,
    };
  }

  private async attachDeckCounts(page: VoteDeckMeaning[]): Promise<void> {
    if (page.length === 0) return;
    const targets = page.map((m) => ({ entityType: 'meaning' as const, entityId: m.id }));
    const counts = await this.countMany(targets);
    for (const item of page) {
      const c = counts.get(voteTargetKey({ entityType: 'meaning', entityId: item.id }));
      item.upvotes = c?.upvotes ?? 0;
      item.downvotes = c?.downvotes ?? 0;
      item.totalVotes = item.upvotes + item.downvotes;
    }
  }

  async getPeriksaKataStats(
    days: number,
    now = new Date(),
  ): Promise<Omit<PeriksaKataStats, 'days' | 'thresholds'>> {
    const wargaId = VOTING_WARGA_USER_ID;
    const feedSafe = feedSafeUsageLabelsSql();
    const pendingCond = and(
      eq(meanings.status, 'published'),
      eq(meanings.isVerified, false),
      eq(words.status, 'published'),
      feedSafe,
    );
    const wargaVerifiedCond = and(
      eq(meanings.status, 'published'),
      eq(meanings.isVerified, true),
      eq(meanings.verifiedBy, wargaId),
    );

    const [summaryRow, dailyRows, recentRows] = await Promise.all([
      this.db
        .select({
          meaningsVerifiedByWarga: sql<number>`coalesce(sum(case when ${wargaVerifiedCond} then 1 else 0 end), 0)`.mapWith(
            Number,
          ),
          distinctWordsWithWargaMeaning: sql<number>`coalesce(count(distinct case when ${wargaVerifiedCond} then ${meanings.wordId} end), 0)`.mapWith(
            Number,
          ),
          pendingUnverifiedMeanings: sql<number>`coalesce(sum(case when ${pendingCond} then 1 else 0 end), 0)`.mapWith(
            Number,
          ),
          pendingWithAnyVote: sql<number>`coalesce(sum(case when ${pendingCond} and coalesce(${meaningVoteCounts.total}, 0) > 0 then 1 else 0 end), 0)`.mapWith(
            Number,
          ),
          wordsFullyAttributedWarga: sql<number>`(select count(*) from ${words} where ${words.isVerified} = 1 and ${words.verifiedBy} = ${wargaId} and ${words.status} = 'published' and ${words.deletedAt} is null)`.mapWith(
            Number,
          ),
          meaningsRejectedByWarga: sql<number>`(select count(*) from ${auditLogs} where ${auditLogs.userId} = ${wargaId} and ${auditLogs.entityType} = 'meaning' and ${auditLogs.action} = 'reject')`.mapWith(
            Number,
          ),
          totalMeaningVoteRows: sql<number>`(select coalesce(sum(${meaningVoteCounts.total}), 0) from ${meaningVoteCounts})`.mapWith(
            Number,
          ),
          uniqueVotersOnMeanings: sql<number>`(select count(distinct ${votes.userId}) from ${votes} where ${votes.entityType} = 'meaning')`.mapWith(
            Number,
          ),
        })
        .from(meanings)
        .innerJoin(words, eq(meanings.wordId, words.id))
        .leftJoin(meaningVoteCounts, eq(meaningVoteCounts.meaningId, meanings.id))
        .where(and(isNull(meanings.deletedAt), isNull(words.deletedAt))),
      this.fetchDailyWargaVerified(days, now, wargaId),
      this.db
        .select({
          wordId: meanings.wordId,
          meaningId: meanings.id,
          lemma: words.lemma,
          verifiedAt: meanings.verifiedAt,
        })
        .from(meanings)
        .innerJoin(words, eq(meanings.wordId, words.id))
        .where(
          and(
            isNull(meanings.deletedAt),
            isNull(words.deletedAt),
            eq(meanings.status, 'published'),
            eq(meanings.isVerified, true),
            eq(meanings.verifiedBy, wargaId),
            isNotNull(meanings.verifiedAt),
          ),
        )
        .orderBy(desc(meanings.verifiedAt), desc(meanings.id))
        .limit(20),
    ]);

    const s = summaryRow[0];
    return {
      summary: {
        meaningsVerifiedByWarga: s?.meaningsVerifiedByWarga ?? 0,
        distinctWordsWithWargaMeaning: s?.distinctWordsWithWargaMeaning ?? 0,
        wordsFullyAttributedWarga: s?.wordsFullyAttributedWarga ?? 0,
        pendingUnverifiedMeanings: s?.pendingUnverifiedMeanings ?? 0,
        pendingWithAnyVote: s?.pendingWithAnyVote ?? 0,
        meaningsRejectedByWarga: s?.meaningsRejectedByWarga ?? 0,
        totalMeaningVoteRows: s?.totalMeaningVoteRows ?? 0,
        uniqueVotersOnMeanings: s?.uniqueVotersOnMeanings ?? 0,
      },
      dailyVerified: dailyRows,
      recentVerified: recentRows
        .filter((r) => r.verifiedAt != null)
        .map((r) => ({
          wordId: r.wordId,
          meaningId: r.meaningId,
          lemma: r.lemma,
          verifiedAt: r.verifiedAt as Date,
        })),
    };
  }

  private async fetchDailyWargaVerified(
    days: number,
    now: Date,
    wargaId: string,
  ): Promise<PeriksaKataStats['dailyVerified']> {
    const todayWib = wibDateString(now);
    const start = windowStartFromDays(todayWib, days);
    const wibDateExpr = sql<string>`strftime('%Y-%m-%d', datetime(${meanings.verifiedAt} / 1000, 'unixepoch', '+7 hours'))`;

    const rows = await this.db
      .select({
        date_wib: wibDateExpr,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(meanings)
      .where(
        and(
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
          eq(meanings.isVerified, true),
          eq(meanings.verifiedBy, wargaId),
          isNotNull(meanings.verifiedAt),
          gte(meanings.verifiedAt, start),
        ),
      )
      .groupBy(wibDateExpr);

    const byDay = new Map(rows.map((r) => [r.date_wib, r.count]));
    return lastNDaysWib(todayWib, days).map((date) => ({
      dateWib: date,
      count: byDay.get(date) ?? 0,
    }));
  }
}
