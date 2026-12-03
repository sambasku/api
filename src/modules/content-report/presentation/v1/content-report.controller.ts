import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { ContentReport } from '../../domain/entities/content-report.entity';
import type { SubmitContentReportUseCase } from '../../application/use-cases/submit-content-report.use-case';
import type { ListContentReportsUseCase } from '../../application/use-cases/list-content-reports.use-case';
import type { ResolveContentReportUseCase } from '../../application/use-cases/resolve-content-report.use-case';
import type {
  ListContentReportsQuery,
  ResolveContentReportBody,
  SubmitContentReportBody,
} from './validators/content-report.validator';

function truncateBody(body: string | null, max = 280): string | null {
  if (body == null) return null;
  const t = body.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

export function toContentReportItem(row: ContentReport) {
  const snap = row.targetSnapshot
    ? {
        ...row.targetSnapshot,
        body: truncateBody(row.targetSnapshot.body),
      }
    : null;
  return {
    id: row.id,
    target_type: row.targetType,
    target_id: row.targetId,
    target_snapshot: snap,
    // Snapshot tetap ada; target_missing = konten live sudah hilang (cek di phase console).
    // Phase 1: flag false jika snapshot ada (bukti tersimpan).
    target_missing: snap == null,
    user_id: row.userId,
    username: row.username,
    display_name: row.displayName,
    reason_code: row.reasonCode,
    note: row.note,
    status: row.status,
    resolution: row.resolution,
    resolution_note: row.resolutionNote,
    created_at: row.createdAt.toISOString(),
    resolved_at: row.resolvedAt?.toISOString() ?? null,
  };
}

export class ContentReportController {
  constructor(
    private readonly deps: {
      submit: SubmitContentReportUseCase;
      list: ListContentReportsUseCase;
      resolve: ResolveContentReportUseCase;
    },
  ) {}

  async submit(
    c: Context<{ Variables: AppVariables }>,
    body: SubmitContentReportBody,
  ) {
    const user = this.requireUser(c);
    const result = await this.deps.submit.execute({
      targetType: body.target_type,
      targetId: body.target_id,
      userId: user.user_id,
      reasonCode: body.reason_code,
      note: body.note,
      requestId: c.get('requestId') ?? null,
    });
    const row = result.report;
    return c.json(
      {
        data: {
          id: row.id,
          target_type: row.targetType,
          target_id: row.targetId,
          reason_code: row.reasonCode,
          status: 'open' as const,
          created_at: row.createdAt.toISOString(),
        },
      },
      result.created ? 201 : 200,
    );
  }

  async list(c: Context, query: ListContentReportsQuery) {
    const page = await this.deps.list.execute({
      status: query.status,
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: page.items.map(toContentReportItem),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async resolve(c: Context, id: string, body: ResolveContentReportBody) {
    const user = this.requireUser(c);
    const row = await this.deps.resolve.execute({
      id,
      resolution: body.resolution,
      note: body.note ?? null,
      actorId: user.user_id,
      requestId: this.requestId(c),
    });
    return c.json({ success: true as const, data: toContentReportItem(row) });
  }

  private requireUser(c: Context): AuthUser {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    return user;
  }

  private requestId(c: Context): string | undefined {
    return (c as Context<{ Variables: AppVariables }>).get('requestId');
  }
}
