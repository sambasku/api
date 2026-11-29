import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { PHOTO_COMMENT_KINDS } from './photo-comments.schema';
import { users } from './users.schema';

/** Love foto UGC - kunci sama komentar foto (`photo_kind` + `photo_ref`). */
export const photoLoves = sqliteTable(
  'photo_loves',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    photoKind: text('photo_kind', { enum: PHOTO_COMMENT_KINDS }).notNull(),
    photoRef: text('photo_ref').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('photo_loves_user_photo_uidx').on(
      t.userId,
      t.photoKind,
      t.photoRef,
    ),
    index('photo_loves_photo_idx').on(t.photoKind, t.photoRef),
  ],
);
