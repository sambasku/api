import { eq } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { comments } from '@/shared/database/drizzle/schema/comments.schema';
import { articleComments } from '@/shared/database/drizzle/schema/encyclopedia.schema';
import { jinyeComments } from '@/shared/database/drizzle/schema/jinye.schema';
import { placeComments } from '@/shared/database/drizzle/schema/place-comments.schema';
import { usahaComments } from '@/shared/database/drizzle/schema/usaha-comments.schema';
import { cuisineComments } from '@/shared/database/drizzle/schema/cuisine-comments.schema';
import { eventComments } from '@/shared/database/drizzle/schema/event-comments.schema';
import { karyaComments } from '@/shared/database/drizzle/schema/karya-comments.schema';
import { photoComments } from '@/shared/database/drizzle/schema/photo-comments.schema';
import { tuturAdatComments } from '@/shared/database/drizzle/schema/tutur-adat.schema';
import { NotFoundError } from '@/shared/errors/app-error';
import type { CommentReactionTarget } from '../domain/repositories/comment-reaction.repository';

export type ResolvedCommentReactionTarget = {
  ownerId: string;
  /** Parent entity id for deep link / activity target. */
  parentId: string;
  /** Wire action kind for inbox/push. */
  actionKind: string;
};

function notFound(): never {
  throw new NotFoundError('COMMENT_NOT_FOUND', 'Komentar tidak ditemukan');
}

export async function resolveCommentReactionTarget(
  db: AppDatabase,
  target: CommentReactionTarget,
): Promise<ResolvedCommentReactionTarget> {
  const { targetType, targetId } = target;

  if (targetType === 'comment') {
    const row = (
      await db
        .select({
          userId: comments.userId,
          status: comments.status,
          parentId: comments.wordId,
        })
        .from(comments)
        .where(eq(comments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'word' };
  }

  if (targetType === 'article_comment') {
    const row = (
      await db
        .select({
          userId: articleComments.userId,
          status: articleComments.status,
          parentId: articleComments.articleId,
        })
        .from(articleComments)
        .where(eq(articleComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return {
      ownerId: row.userId,
      parentId: row.parentId,
      actionKind: 'article',
    };
  }

  if (targetType === 'jinye_comment') {
    const row = (
      await db
        .select({
          userId: jinyeComments.userId,
          status: jinyeComments.status,
          parentId: jinyeComments.jinyeId,
        })
        .from(jinyeComments)
        .where(eq(jinyeComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'jinye' };
  }

  if (targetType === 'place_comment') {
    const row = (
      await db
        .select({
          userId: placeComments.userId,
          status: placeComments.status,
          parentId: placeComments.placeId,
        })
        .from(placeComments)
        .where(eq(placeComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'place' };
  }

  if (targetType === 'usaha_comment') {
    const row = (
      await db
        .select({
          userId: usahaComments.userId,
          status: usahaComments.status,
          parentId: usahaComments.usahaId,
        })
        .from(usahaComments)
        .where(eq(usahaComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'usaha' };
  }

  if (targetType === 'cuisine_comment') {
    const row = (
      await db
        .select({
          userId: cuisineComments.userId,
          status: cuisineComments.status,
          parentId: cuisineComments.cuisineId,
        })
        .from(cuisineComments)
        .where(eq(cuisineComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return {
      ownerId: row.userId,
      parentId: row.parentId,
      actionKind: 'cuisine',
    };
  }

  if (targetType === 'event_comment') {
    const row = (
      await db
        .select({
          userId: eventComments.userId,
          status: eventComments.status,
          parentId: eventComments.eventId,
        })
        .from(eventComments)
        .where(eq(eventComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'event' };
  }

  if (targetType === 'karya_comment') {
    const row = (
      await db
        .select({
          userId: karyaComments.userId,
          status: karyaComments.status,
          parentId: karyaComments.karyaId,
        })
        .from(karyaComments)
        .where(eq(karyaComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'karya' };
  }

  if (targetType === 'photo_comment') {
    const row = (
      await db
        .select({
          userId: photoComments.userId,
          status: photoComments.status,
          parentId: photoComments.hostId,
        })
        .from(photoComments)
        .where(eq(photoComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return { ownerId: row.userId, parentId: row.parentId, actionKind: 'photo' };
  }

  if (targetType === 'tutur_adat_comment') {
    const row = (
      await db
        .select({
          userId: tuturAdatComments.userId,
          status: tuturAdatComments.status,
          parentId: tuturAdatComments.entryId,
        })
        .from(tuturAdatComments)
        .where(eq(tuturAdatComments.id, targetId))
        .limit(1)
    )[0];
    if (!row || row.status !== 'published') notFound();
    return {
      ownerId: row.userId,
      parentId: row.parentId,
      actionKind: 'tutur_adat',
    };
  }

  notFound();
}

export class CommentReactionTargetResolver {
  constructor(private readonly db: AppDatabase) {}

  execute(target: CommentReactionTarget): Promise<ResolvedCommentReactionTarget> {
    return resolveCommentReactionTarget(this.db, target);
  }
}
