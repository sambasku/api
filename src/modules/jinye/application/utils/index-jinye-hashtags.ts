import type { IndexHashtagsService } from '@/modules/hashtag/application/index-hashtags.service';

type JinyeHashtagRow = {
  id: string;
  userId: string;
  body: string;
  quoteBody?: string | null;
  repostOfId?: string | null;
};

export type JinyeHashtagIndex = Pick<
  IndexHashtagsService,
  'indexHashtags' | 'clearHashtagsForSource'
>;

/**
 * Teks yang user tulis pada baris ini. Null = repost polos (jangan indeks,
 * dan jangan sentuh tag OP). Quote memakai caption; kalau caption dan body
 * sama-sama terisi, keduanya diindeks (edit menyimpan teks baru di body).
 */
export function jinyeHashtagText(row: JinyeHashtagRow): string | null {
  if (row.repostOfId && !row.quoteBody) return null;
  const caption = row.quoteBody?.trim() ?? '';
  const body = row.body?.trim() ?? '';
  if (caption && body) return `${caption}\n${body}`;
  if (caption) return caption;
  return row.body;
}

export async function indexJinyeHashtags(
  hashtags: JinyeHashtagIndex | undefined,
  row: JinyeHashtagRow,
  createdAt: Date,
): Promise<void> {
  if (!hashtags) return;
  const body = jinyeHashtagText(row);
  if (body == null) return;
  await hashtags.indexHashtags({
    sourceKind: 'jinye',
    sourceId: row.id,
    authorId: row.userId,
    body,
    createdAt,
  });
}

export async function clearJinyeHashtags(
  hashtags: JinyeHashtagIndex | undefined,
  sourceId: string,
): Promise<void> {
  if (!hashtags) return;
  await hashtags.clearHashtagsForSource({
    sourceKind: 'jinye',
    sourceId,
  });
}
