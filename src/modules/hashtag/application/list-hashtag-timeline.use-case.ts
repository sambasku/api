import type {
  HashtagTimelineItem,
  HashtagTimelineRepository,
} from '../domain/hashtag-timeline.repository';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export interface ListHashtagTimelineQuery {
  tag: string;
  viewerId?: string | null;
  limit?: number;
  cursor?: string | null;
}

export interface ListHashtagTimelineResult {
  items: HashtagTimelineItem[];
  nextCursor: string | null;
}

/** Tag wire: lower a-z only (sama parse). Invalid → timeline kosong. */
export function normalizeTimelineTag(raw: string): string | null {
  const tag = raw.trim().replace(/^#/, '').toLowerCase();
  if (!tag || tag.length > 50 || !/^[a-z]+$/.test(tag)) return null;
  return tag;
}

export function encodeTimelineCursor(item: HashtagTimelineItem): string {
  return Buffer.from(
    `${item.createdAt.getTime()}:${item.useId}`,
    'utf8',
  ).toString('base64url');
}

export function decodeTimelineCursor(
  raw: string | null | undefined,
): { createdAt: Date; useId: string } | null {
  if (!raw) return null;
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx <= 0) return null;
    const ms = Number(decoded.slice(0, idx));
    const useId = decoded.slice(idx + 1);
    if (!Number.isFinite(ms) || !useId) return null;
    return { createdAt: new Date(ms), useId };
  } catch {
    return null;
  }
}

export class ListHashtagTimelineUseCase {
  constructor(private readonly repo: HashtagTimelineRepository) {}

  async execute(query: ListHashtagTimelineQuery): Promise<ListHashtagTimelineResult> {
    const tag = normalizeTimelineTag(query.tag);
    if (!tag) return { items: [], nextCursor: null };

    const limit = Math.min(
      Math.max(1, query.limit ?? DEFAULT_LIMIT),
      MAX_LIMIT,
    );
    const cursor = decodeTimelineCursor(query.cursor);

    const rows = await this.repo.listTimeline({
      tag,
      viewerId: query.viewerId ?? null,
      limit: limit + 1,
      cursor,
    });

    const page = rows.slice(0, limit);
    const nextCursor =
      rows.length > limit && page.length > 0
        ? encodeTimelineCursor(page[page.length - 1]!)
        : null;

    return { items: page, nextCursor };
  }
}
