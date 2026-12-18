import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  contentReports,
  type ContentReportSnapshot,
  type ContentReportTarget,
} from '@/shared/database/drizzle/schema/content-reports.schema';
import {
  articleComments,
  chatMessages,
  comments,
  cuisineComments,
  discussions,
  eventComments,
  karyaComments,
  photoComments,
  placeComments,
  usahaComments,
  users,
} from '@/shared/database/drizzle/schema';
import { generateId } from '@/shared/utils/ulid';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { ContentReport } from '../domain/entities/content-report.entity';
import type {
  ContentReportListFilter,
  ContentReportRepository,
  ContentTargetLookup,
} from '../domain/repositories/content-report.repository';

type ReportRow = typeof contentReports.$inferSelect;

function mapRow(
  row: ReportRow,
  reporter?: { username: string | null; displayName: string | null },
): ContentReport {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    userId: row.userId,
    username: reporter?.username ?? null,
    displayName: reporter?.displayName?.trim() || reporter?.username || null,
    reasonCode: row.reasonCode,
    note: row.note ?? null,
    targetSnapshot: row.targetSnapshot ?? null,
    reporterEvidence: row.reporterEvidence ?? [],
    status: row.status,
    resolution: row.resolution ?? null,
    resolutionNote: row.resolutionNote ?? null,
    resolvedBy: row.resolvedBy ?? null,
    resolvedAt: row.resolvedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function asLookup(row: {
  ownerId: string;
  body: string | null;
  status: string | null;
  username: string | null;
  displayName: string | null;
  imageUrls?: string[] | null;
}): ContentTargetLookup {
  return {
    ownerId: row.ownerId,
    body: row.body,
    imageUrls: row.imageUrls ?? null,
    status: row.status,
    username: row.username,
    displayName: row.displayName?.trim() || row.username,
  };
}

export class ContentReportRepositoryImpl implements ContentReportRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: {
    targetType: ContentReportTarget;
    targetId: string;
    userId: string;
    reasonCode: string;
    note?: string | null;
    targetSnapshot: ContentReportSnapshot;
    reporterEvidence?: ReportRow['reporterEvidence'];
  }): Promise<ContentReport> {
    const id = generateId();
    await this.db.insert(contentReports).values({
      id,
      targetType: input.targetType,
      targetId: input.targetId,
      userId: input.userId,
      reasonCode: input.reasonCode as ReportRow['reasonCode'],
      note: input.note ?? null,
      targetSnapshot: input.targetSnapshot,
      reporterEvidence: input.reporterEvidence ?? [],
      status: 'open',
    });
    const [row] = await this.db
      .select()
      .from(contentReports)
      .where(eq(contentReports.id, id))
      .limit(1);
    if (!row) throw new Error('content report insert failed');
    return mapRow(row);
  }

  async findById(id: string): Promise<ContentReport | null> {
    const [row] = await this.db
      .select({
        report: contentReports,
        username: users.username,
        displayName: users.displayName,
      })
      .from(contentReports)
      .leftJoin(users, eq(users.id, contentReports.userId))
      .where(eq(contentReports.id, id))
      .limit(1);
    return row
      ? mapRow(row.report, {
          username: row.username,
          displayName: row.displayName,
        })
      : null;
  }

  async findOpenByUser(
    targetType: ContentReportTarget,
    targetId: string,
    userId: string,
  ): Promise<ContentReport | null> {
    const [row] = await this.db
      .select()
      .from(contentReports)
      .where(
        and(
          eq(contentReports.targetType, targetType),
          eq(contentReports.targetId, targetId),
          eq(contentReports.userId, userId),
          eq(contentReports.status, 'open'),
        ),
      )
      .limit(1);
    return row ? mapRow(row) : null;
  }

  async list(filter: ContentReportListFilter): Promise<CursorPage<ContentReport>> {
    const rows = await this.db
      .select({
        report: contentReports,
        username: users.username,
        displayName: users.displayName,
      })
      .from(contentReports)
      .leftJoin(users, eq(users.id, contentReports.userId))
      .where(
        and(
          filter.status ? eq(contentReports.status, filter.status) : undefined,
          filter.cursor ? lt(contentReports.id, filter.cursor) : undefined,
        ),
      )
      .orderBy(desc(contentReports.id))
      .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;
    const items = page.map((r) =>
      mapRow(r.report, { username: r.username, displayName: r.displayName }),
    );
    return {
      items,
      nextCursor: hasMore && items.length > 0 ? items[items.length - 1].id : null,
      hasMore,
    };
  }

  async resolve(input: {
    id: string;
    status: 'resolved' | 'dismissed';
    resolution: 'dismissed' | 'taken_down';
    resolutionNote?: string | null;
    resolvedBy: string;
  }): Promise<boolean> {
    const now = new Date();
    const updated = await this.db
      .update(contentReports)
      .set({
        status: input.status,
        resolution: input.resolution,
        resolutionNote: input.resolutionNote ?? null,
        resolvedBy: input.resolvedBy,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(and(eq(contentReports.id, input.id), eq(contentReports.status, 'open')))
      .returning({ id: contentReports.id });
    return updated.length > 0;
  }

  async resolveAllOpenForTarget(input: {
    targetType: ContentReportTarget;
    targetId: string;
    resolutionNote?: string | null;
    resolvedBy: string;
  }): Promise<void> {
    const now = new Date();
    await this.db
      .update(contentReports)
      .set({
        status: 'resolved',
        resolution: 'taken_down',
        resolutionNote: input.resolutionNote ?? null,
        resolvedBy: input.resolvedBy,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(contentReports.targetType, input.targetType),
          eq(contentReports.targetId, input.targetId),
          eq(contentReports.status, 'open'),
        ),
      );
  }

  async findTarget(
    targetType: ContentReportTarget,
    targetId: string,
  ): Promise<ContentTargetLookup | null> {
    switch (targetType) {
      case 'comment':
        return this.findPublishedComment(comments, targetId);
      case 'place_comment':
        return this.findPublishedComment(placeComments, targetId);
      case 'event_comment':
        return this.findPublishedComment(eventComments, targetId);
      case 'karya_comment':
        return this.findPublishedComment(karyaComments, targetId);
      case 'usaha_comment':
        return this.findPublishedComment(usahaComments, targetId);
      case 'cuisine_comment':
        return this.findPublishedComment(cuisineComments, targetId);
      case 'photo_comment':
        return this.findPublishedComment(photoComments, targetId);
      case 'article_comment':
        return this.findPublishedComment(articleComments, targetId);
      case 'discussion': {
        const [row] = await this.db
          .select({
            ownerId: discussions.userId,
            body: discussions.body,
            status: discussions.status,
            username: users.username,
            displayName: users.displayName,
            images: discussions.images,
          })
          .from(discussions)
          .leftJoin(users, eq(users.id, discussions.userId))
          .where(
            and(eq(discussions.id, targetId), eq(discussions.status, 'published')),
          )
          .limit(1);
        if (!row) return null;
        const urls = Array.isArray(row.images)
          ? row.images
              .map((img) =>
                typeof img === 'object' && img && 'url' in img
                  ? String((img as { url?: unknown }).url ?? '')
                  : '',
              )
              .filter(Boolean)
          : [];
        return asLookup({
          ownerId: row.ownerId,
          body: row.body,
          status: row.status,
          username: row.username,
          displayName: row.displayName,
          imageUrls: urls.length ? urls : null,
        });
      }
      case 'chat_message': {
        const [row] = await this.db
          .select({
            ownerId: chatMessages.userId,
            body: chatMessages.body,
            username: chatMessages.username,
            displayName: chatMessages.displayName,
          })
          .from(chatMessages)
          .where(and(eq(chatMessages.id, targetId), isNull(chatMessages.deletedAt)))
          .limit(1);
        if (!row) return null;
        return asLookup({
          ownerId: row.ownerId,
          body: row.body,
          status: 'active',
          username: row.username,
          displayName: row.displayName,
        });
      }
      case 'user':
      case 'voice_participant': {
        const [row] = await this.db
          .select({
            ownerId: users.id,
            username: users.username,
            displayName: users.displayName,
            isActive: users.isActive,
            deletedAt: users.deletedAt,
          })
          .from(users)
          .where(eq(users.id, targetId))
          .limit(1);
        if (!row || row.deletedAt || !row.isActive) return null;
        return asLookup({
          ownerId: row.ownerId,
          body: null,
          status: 'active',
          username: row.username,
          displayName: row.displayName,
        });
      }
      default:
        return null;
    }
  }

  async listExistingTargetIds(
    targetType: ContentReportTarget,
    targetIds: string[],
  ): Promise<Set<string>> {
    const ids = [...new Set(targetIds.filter(Boolean))];
    if (ids.length === 0) return new Set();

    switch (targetType) {
      case 'comment':
        return this.existingPublishedCommentIds(comments, ids);
      case 'place_comment':
        return this.existingPublishedCommentIds(placeComments, ids);
      case 'event_comment':
        return this.existingPublishedCommentIds(eventComments, ids);
      case 'karya_comment':
        return this.existingPublishedCommentIds(karyaComments, ids);
      case 'usaha_comment':
        return this.existingPublishedCommentIds(usahaComments, ids);
      case 'cuisine_comment':
        return this.existingPublishedCommentIds(cuisineComments, ids);
      case 'photo_comment':
        return this.existingPublishedCommentIds(photoComments, ids);
      case 'article_comment':
        return this.existingPublishedCommentIds(articleComments, ids);
      case 'discussion': {
        const rows = await this.db
          .select({ id: discussions.id })
          .from(discussions)
          .where(
            and(inArray(discussions.id, ids), eq(discussions.status, 'published')),
          );
        return new Set(rows.map((r) => r.id));
      }
      case 'chat_message': {
        const rows = await this.db
          .select({ id: chatMessages.id })
          .from(chatMessages)
          .where(
            and(inArray(chatMessages.id, ids), isNull(chatMessages.deletedAt)),
          );
        return new Set(rows.map((r) => r.id));
      }
      case 'user':
      case 'voice_participant': {
        const rows = await this.db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              inArray(users.id, ids),
              eq(users.isActive, true),
              isNull(users.deletedAt),
            ),
          );
        return new Set(rows.map((r) => r.id));
      }
      default:
        return new Set();
    }
  }

  private async existingPublishedCommentIds(
    table:
      | typeof comments
      | typeof placeComments
      | typeof eventComments
      | typeof karyaComments
      | typeof usahaComments
      | typeof cuisineComments
      | typeof photoComments
      | typeof articleComments,
    ids: string[],
  ): Promise<Set<string>> {
    const rows = await this.db
      .select({ id: table.id })
      .from(table)
      .where(and(inArray(table.id, ids), eq(table.status, 'published')));
    return new Set(rows.map((r) => r.id));
  }

  private async findPublishedComment(
    table:
      | typeof comments
      | typeof placeComments
      | typeof eventComments
      | typeof karyaComments
      | typeof usahaComments
      | typeof cuisineComments
      | typeof photoComments
      | typeof articleComments,
    targetId: string,
  ): Promise<ContentTargetLookup | null> {
    const [row] = await this.db
      .select({
        ownerId: table.userId,
        body: table.body,
        status: table.status,
        username: users.username,
        displayName: users.displayName,
      })
      .from(table)
      .leftJoin(users, eq(users.id, table.userId))
      .where(and(eq(table.id, targetId), eq(table.status, 'published')))
      .limit(1);
    if (!row) return null;
    return asLookup(row);
  }
}
