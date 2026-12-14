import { describe, expect, it, vi } from 'vitest';
import * as applyRelatedModule from '@/modules/content-link/application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '@/modules/content-link/application/content-link.use-cases';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type {
  ArticleContribution,
  ArticlePayload,
} from '../../domain/entities/encyclopedia.entity';
import type { ArticleRepository } from '../../domain/repositories/encyclopedia.repository';
import { ReviewArticleContributionUseCase } from '../../application/use-cases/encyclopedia-contribution.use-cases';

const USER = '01USER00000000000000000001';
const REVIEWER = '01REVIEW000000000000000001';
const CONTRIB_ID = '01CONTRIB0000000000000001';
const ARTICLE_ID = '01ARTICLE0000000000000001';

vi.mock('../../application/use-cases/article.use-cases', () => ({
  CreateArticleUseCase: vi.fn(function CreateArticleUseCaseMock() {
    return {
      execute: vi.fn(async () => ({ id: ARTICLE_ID })),
    };
  }),
  UpdateArticleUseCase: vi.fn(function UpdateArticleUseCaseMock() {
    return {
      execute: vi.fn(async () => undefined),
    };
  }),
  validateArticlePayload: vi.fn(),
}));

function basePayload(overrides: Partial<ArticlePayload> = {}): ArticlePayload {
  return {
    title: 'Sejarah Sambas',
    excerpt: 'Ringkas.',
    body_md: 'Isi artikel cukup panjang untuk publish.',
    category_id: 'sejarah',
    tags: ['sambas'],
    ...overrides,
  };
}

function pendingNew(payload: ArticlePayload): ArticleContribution {
  return {
    id: CONTRIB_ID,
    userId: USER,
    username: null,
    displayName: null,
    kind: 'new',
    articleId: null,
    articleSlug: null,
    articleTitle: null,
    payload,
    baseUpdatedAt: null,
    status: 'pending',
    resultArticleId: null,
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
    reviewedAt: null,
  };
}

function makeReplace(): ReplaceContentLinksUseCase {
  return {
    execute: vi.fn(async () => undefined),
  } as unknown as ReplaceContentLinksUseCase;
}

function makeReviewUseCase(
  contribution: ArticleContribution,
  replace: ReplaceContentLinksUseCase,
) {
  const repo = {
    findContributionById: vi.fn(async () => contribution),
    setContributionStatus: vi.fn(async () => contribution),
  } as unknown as ArticleRepository;
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditLogRepository;
  return new ReviewArticleContributionUseCase(repo, audit, undefined, replace);
}

describe('ReviewArticleContributionUseCase content_links', () => {
  it('approve tanpa related tidak memanggil replace', async () => {
    const replace = makeReplace();
    const uc = makeReviewUseCase(pendingNew(basePayload()), replace);

    await uc.execute({
      contributionId: CONTRIB_ID,
      decision: 'approve',
      reviewerId: REVIEWER,
    });

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it('approve dengan related memanggil replace', async () => {
    const replace = makeReplace();
    const uc = makeReviewUseCase(
      pendingNew(
        basePayload({
          related: [{ kind: 'word', slug: 'makan' }],
        }),
      ),
      replace,
    );

    await uc.execute({
      contributionId: CONTRIB_ID,
      decision: 'approve',
      reviewerId: REVIEWER,
    });

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'article', id: ARTICLE_ID },
      related: [{ kind: 'word', slug: 'makan' }],
      createdBy: USER,
    });
  });

  it('approve dengan related [] memanggil replace dengan []', async () => {
    const replace = makeReplace();
    const uc = makeReviewUseCase(
      pendingNew(basePayload({ related: [] })),
      replace,
    );

    await uc.execute({
      contributionId: CONTRIB_ID,
      decision: 'approve',
      reviewerId: REVIEWER,
    });

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: 'article', id: ARTICLE_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe('applyRelatedFromContribution integration', () => {
  it('approve new memanggil applyRelatedFromContribution', async () => {
    const applySpy = vi.spyOn(applyRelatedModule, 'applyRelatedFromContribution');
    const replace = makeReplace();
    const uc = makeReviewUseCase(
      pendingNew(basePayload({ related: [{ kind: 'place', slug: 'curug' }] })),
      replace,
    );

    await uc.execute({
      contributionId: CONTRIB_ID,
      decision: 'approve',
      reviewerId: REVIEWER,
    });

    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: 'article',
      anchorId: ARTICLE_ID,
      related: [{ kind: 'place', slug: 'curug' }],
      createdBy: USER,
    });
  });
});