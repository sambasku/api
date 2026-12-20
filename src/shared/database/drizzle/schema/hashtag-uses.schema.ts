import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { hashtags } from './hashtags.schema';
import { users } from './users.schema';

/**
 * Satu baris = satu tag pada satu sumber teks sosial (publish/edit replace).
 * Soft-delete sumber = hapus baris (opsi A, spec hashtag hub).
 */
export const hashtagUses = sqliteTable(
  'hashtag_uses',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    hashtagId: text('hashtag_id')
      .notNull()
      .references(() => hashtags.id),
    // Union aplikasi: HashtagSourceKind di hashtag-index.repository.ts
    // (jinye | chat | comment | pantun | pantun_reply | discussion | discussion_reply).
    sourceKind: text('source_kind').notNull(),
    sourceId: text('source_id').notNull(),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [
    uniqueIndex('hashtag_uses_source_tag_uidx').on(t.sourceKind, t.sourceId, t.hashtagId),
    index('hashtag_uses_tag_created_idx').on(t.hashtagId, t.createdAt),
    index('hashtag_uses_author_tag_idx').on(t.authorId, t.hashtagId, t.createdAt),
  ],
);