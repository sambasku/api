import type { IndexHashtagsService } from './index-hashtags.service';
import type { HashtagSourceKind } from '../domain/hashtag-index.repository';

export type SocialHashtagIndex = Pick<
  IndexHashtagsService,
  'indexHashtags' | 'clearHashtagsForSource'
>;

export async function indexSocialHashtags(
  hashtags: SocialHashtagIndex | undefined,
  input: {
    sourceKind: HashtagSourceKind;
    sourceId: string;
    authorId: string;
    body: string;
    createdAt: Date;
  },
): Promise<void> {
  if (!hashtags) return;
  await hashtags.indexHashtags(input);
}

export async function clearSocialHashtags(
  hashtags: SocialHashtagIndex | undefined,
  sourceKind: HashtagSourceKind,
  sourceId: string,
): Promise<void> {
  if (!hashtags) return;
  await hashtags.clearHashtagsForSource({ sourceKind, sourceId });
}

export async function indexCommentHashtags(
  hashtags: SocialHashtagIndex | undefined,
  row: { id: string; userId: string; body: string },
  createdAt: Date,
): Promise<void> {
  await indexSocialHashtags(hashtags, {
    sourceKind: 'comment',
    sourceId: row.id,
    authorId: row.userId,
    body: row.body,
    createdAt,
  });
}
