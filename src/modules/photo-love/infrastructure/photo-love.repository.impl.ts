import { and, eq, inArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { photoLoves } from '@/shared/database/drizzle/schema/photo-loves.schema';
import { generateId } from '@/shared/utils/ulid';
import { isUniqueViolation } from '@/shared/database/drizzle/sqlite-errors';
import type { PhotoCommentKind } from '@/modules/photo-comment/domain/entities/photo-comment.entity';
import type {
  PhotoLove,
  PhotoLoveRepository,
} from '../domain/repositories/photo-love.repository';

function toLove(row: typeof photoLoves.$inferSelect): PhotoLove {
  return {
    id: row.id,
    userId: row.userId,
    photoKind: row.photoKind,
    photoRef: row.photoRef,
    createdAt: row.createdAt,
  };
}

export class PhotoLoveRepositoryImpl implements PhotoLoveRepository {
  constructor(private readonly db: AppDatabase) {}

  async putLove(input: {
    userId: string;
    photoKind: PhotoCommentKind;
    photoRef: string;
  }): Promise<{ love: PhotoLove; created: boolean }> {
    const id = generateId();
    const createdAt = new Date();
    try {
      await this.db.insert(photoLoves).values({
        id,
        userId: input.userId,
        photoKind: input.photoKind,
        photoRef: input.photoRef,
        createdAt,
      });
      return {
        love: {
          id,
          userId: input.userId,
          photoKind: input.photoKind,
          photoRef: input.photoRef,
          createdAt,
        },
        created: true,
      };
    } catch (err) {
      // SQLite sering tulis "UNIQUE constraint failed: photo_loves.user_id, ..."
      // tanpa nama index - cukup cek unique + tabel.
      if (!isUniqueViolation(err)) throw err;
      const hay = err instanceof Error ? err.message : String(err);
      if (!hay.toLowerCase().includes('photo_loves')) throw err;
      const [existing] = await this.db
        .select()
        .from(photoLoves)
        .where(
          and(
            eq(photoLoves.userId, input.userId),
            eq(photoLoves.photoKind, input.photoKind),
            eq(photoLoves.photoRef, input.photoRef),
          ),
        )
        .limit(1);
      if (!existing) throw err;
      return { love: toLove(existing), created: false };
    }
  }

  async deleteLove(
    userId: string,
    photoKind: PhotoCommentKind,
    photoRef: string,
  ): Promise<boolean> {
    const deleted = await this.db
      .delete(photoLoves)
      .where(
        and(
          eq(photoLoves.userId, userId),
          eq(photoLoves.photoKind, photoKind),
          eq(photoLoves.photoRef, photoRef),
        ),
      )
      .returning({ id: photoLoves.id });
    return deleted.length > 0;
  }

  async hasLove(
    userId: string,
    photoKind: PhotoCommentKind,
    photoRef: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: photoLoves.id })
      .from(photoLoves)
      .where(
        and(
          eq(photoLoves.userId, userId),
          eq(photoLoves.photoKind, photoKind),
          eq(photoLoves.photoRef, photoRef),
        ),
      )
      .limit(1);
    return !!row;
  }

  async countByPhoto(
    photoKind: PhotoCommentKind,
    photoRef: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(photoLoves)
      .where(
        and(
          eq(photoLoves.photoKind, photoKind),
          eq(photoLoves.photoRef, photoRef),
        ),
      );
    return Number(row?.n ?? 0);
  }

  async countByPhotos(
    photoKind: PhotoCommentKind,
    refs: string[],
  ): Promise<Record<string, number>> {
    const unique = [...new Set(refs)];
    if (unique.length === 0) return {};
    const rows = await this.db
      .select({
        ref: photoLoves.photoRef,
        n: sql<number>`count(*)`,
      })
      .from(photoLoves)
      .where(
        and(
          eq(photoLoves.photoKind, photoKind),
          inArray(photoLoves.photoRef, unique),
        ),
      )
      .groupBy(photoLoves.photoRef);
    const out: Record<string, number> = {};
    for (const r of unique) out[r] = 0;
    for (const row of rows) out[row.ref] = Number(row.n);
    return out;
  }

  async listLovedRefs(
    userId: string,
    photoKind: PhotoCommentKind,
    refs: string[],
  ): Promise<Set<string>> {
    const unique = [...new Set(refs)];
    if (unique.length === 0) return new Set();
    const rows = await this.db
      .select({ ref: photoLoves.photoRef })
      .from(photoLoves)
      .where(
        and(
          eq(photoLoves.userId, userId),
          eq(photoLoves.photoKind, photoKind),
          inArray(photoLoves.photoRef, unique),
        ),
      );
    return new Set(rows.map((r) => r.ref));
  }
}
