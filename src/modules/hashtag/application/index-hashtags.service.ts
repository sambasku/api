import { parseHashtags } from '../domain/parse-hashtags';
import type {
  ClearHashtagUsesInput,
  HashtagIndexRepository,
  HashtagSourceKind,
} from '../domain/hashtag-index.repository';

/** Post yang benar-benar menulis uses baru, per author, jendela geser 1 jam. */
export const HASHTAG_TAGGED_POSTS_PER_HOUR = 20;
/** Tag yang belum ada di tabel `hashtags`, per author, jendela geser 24 jam. */
export const HASHTAG_NEW_TAGS_PER_DAY = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface IndexHashtagsInput {
  sourceKind: HashtagSourceKind;
  sourceId: string;
  authorId: string;
  body: string;
  /**
   * Waktu konten asli (bukan `updatedAt` edit). Disimpan di uses dan,
   * untuk post baru, di `hashtag_quota_events`.
   */
  createdAt: Date;
}

export type HashtagHourlyCapInfo = {
  authorId: string;
  sourceKind: HashtagSourceKind;
  sourceId: string;
  posts: number;
};

export class IndexHashtagsService {
  constructor(
    private readonly repo: HashtagIndexRepository,
    private readonly now: () => Date = () => new Date(),
    /** Observabilitas saat cap jam terpicu (silent ke klien). */
    private readonly onHourlyCap?: (info: HashtagHourlyCapInfo) => void,
  ) {}

  async indexHashtags(input: IndexHashtagsInput): Promise<void> {
    const tags = parseHashtags(input.body);
    const source = {
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
    };
    if (tags.length === 0) {
      // Create tanpa tag: jangan DELETE kosong (tekan single-writer).
      // Edit yang menghapus semua tag: clear hanya bila uses memang ada.
      const hasUses = await this.repo.sourceHasUses(source);
      if (hasUses) {
        await this.repo.clear(source);
      }
      return;
    }

    const hasUses = await this.repo.sourceHasUses(source);
    if (!hasUses) {
      const posts = await this.repo.countTaggedPostsSince(
        input.authorId,
        new Date(this.now().getTime() - HOUR_MS),
      );
      if (posts >= HASHTAG_TAGGED_POSTS_PER_HOUR) {
        this.onHourlyCap?.({
          authorId: input.authorId,
          sourceKind: input.sourceKind,
          sourceId: input.sourceId,
          posts,
        });
        return;
      }
    }

    const allowed = await this.allowTags(input.authorId, tags);
    if (allowed.length === 0) {
      await this.repo.clear(source);
      return;
    }

    await this.repo.replace({
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      authorId: input.authorId,
      createdAt: input.createdAt,
      tags: allowed,
      recordQuota: !hasUses,
      quotaAt: this.now(),
    });
  }

  async clearHashtagsForSource(input: ClearHashtagUsesInput): Promise<void> {
    await this.repo.clear(input);
  }

  /**
   * Tag yang sudah ada selalu lolos. Tag baru dipotong sisa kuota harian.
   * Urutan kemunculan dipertahankan.
   */
  private async allowTags(authorId: string, tags: string[]): Promise<string[]> {
    const known = new Set(await this.repo.findExistingTags(tags));
    const freshCount = tags.reduce(
      (n, tag) => n + (known.has(tag) ? 0 : 1),
      0,
    );
    let room = freshCount;
    if (freshCount > 0) {
      const used = await this.repo.countIntroducedTagsSince(
        authorId,
        new Date(this.now().getTime() - DAY_MS),
      );
      room = Math.max(0, HASHTAG_NEW_TAGS_PER_DAY - used);
    }

    const allowed: string[] = [];
    for (const tag of tags) {
      if (known.has(tag)) {
        allowed.push(tag);
        continue;
      }
      if (room <= 0) continue;
      allowed.push(tag);
      room -= 1;
    }
    return allowed;
  }
}
