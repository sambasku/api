import type { IndexHashtagsService } from '@/modules/hashtag/application/index-hashtags.service';
import { stripMarkdown } from '@/shared/markdown/markdown.utils';

type BekesahHashtagRow = {
  id: string;
  userId: string;
  bodyMarkdown: string;
  repostOfId?: string | null;
};

export type BekesahHashtagIndex = Pick<
  IndexHashtagsService,
  'indexHashtags' | 'clearHashtagsForSource'
>;

/**
 * Teks yang diindeks: `stripMarkdown(body)` (D8c). Null = repost polos
 * (body kosong) - jangan indeks, jangan sentuh tag OP.
 */
export function bekesahHashtagText(row: BekesahHashtagRow): string | null {
  if (row.repostOfId && !(row.bodyMarkdown?.trim())) return null;
  return stripMarkdown(row.bodyMarkdown ?? '');
}

export async function indexBekesahHashtags(
  hashtags: BekesahHashtagIndex | undefined,
  row: BekesahHashtagRow,
  createdAt: Date,
): Promise<void> {
  if (!hashtags) return;
  const body = bekesahHashtagText(row);
  if (body == null) return;
  await hashtags.indexHashtags({
    sourceKind: 'bekesah',
    sourceId: row.id,
    authorId: row.userId,
    body,
    createdAt,
  });
}

export async function clearBekesahHashtags(
  hashtags: BekesahHashtagIndex | undefined,
  sourceId: string,
): Promise<void> {
  if (!hashtags) return;
  await hashtags.clearHashtagsForSource({
    sourceKind: 'bekesah',
    sourceId,
  });
}
