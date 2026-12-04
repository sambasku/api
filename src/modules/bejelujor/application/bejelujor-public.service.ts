import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { ForbiddenError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { maskPublicGraph } from '../domain/public-living-mask';
import type { BejelujorSyncRepository } from '../infrastructure/bejelujor-sync.repository';

export interface BejelujorPublicServiceDeps {
  repo: BejelujorSyncRepository;
  now?: () => string;
  publicBaseUrl?: string;
  activityEvents?: RecordActivityEventUseCase;
}

export class BejelujorPublicService {
  private readonly repo: BejelujorSyncRepository;
  private readonly now: () => string;
  private readonly publicBaseUrl: string;
  private readonly activityEvents?: RecordActivityEventUseCase;

  constructor(deps: BejelujorPublicServiceDeps) {
    this.repo = deps.repo;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.publicBaseUrl = (deps.publicBaseUrl ?? 'https://sambasku.com').replace(/\/$/, '');
    this.activityEvents = deps.activityEvents;
  }

  async createShare(
    userId: string,
    treeId: string,
    includeLiving = false,
  ): Promise<{
    slug: string;
    include_living: boolean;
    rev_at_publish: number;
    url: string;
  }> {
    await this.requireOwner(treeId, userId);
    const tree = await this.repo.findTree(treeId);
    if (!tree || tree.deletedAt) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    const slug = generateId().toLowerCase();
    const now = this.now();
    await this.repo.insertPublicShare({
      slug,
      treeId,
      includeLiving: includeLiving ? 1 : 0,
      revAtPublish: tree.rev,
      createdBy: userId,
      createdAt: now,
    });
    const membership = await this.repo.findMembership(treeId, userId);
    const title = membership?.title?.trim() || 'silsilah';
    await this.activityEvents?.safe({
      kind: 'bejelujor_tree_shared',
      actorId: userId,
      targetId: treeId,
      dedupeKey: `bejelujor_tree_shared:${treeId}:${slug}`,
      payload: `Membagikan silsilah "${title}" ke publik`,
    });
    return {
      slug,
      include_living: includeLiving,
      rev_at_publish: tree.rev,
      url: this.publicUrl(slug),
    };
  }

  async listShares(userId: string, treeId: string) {
    await this.requireOwner(treeId, userId);
    const rows = await this.repo.listPublicShares(treeId);
    return {
      shares: rows.map((r) => ({
        slug: r.slug,
        include_living: r.includeLiving === 1,
        rev_at_publish: r.revAtPublish,
        created_at: r.createdAt,
        url: this.publicUrl(r.slug),
      })),
    };
  }

  async revokeShare(userId: string, treeId: string, slug: string) {
    await this.requireOwner(treeId, userId);
    const ok = await this.repo.revokePublicShare(treeId, slug, this.now());
    if (!ok) {
      throw new NotFoundError('SHARE_NOT_FOUND', 'Tautan publik tidak ditemukan.');
    }
    return { slug, revoked: true as const };
  }

  /** GET publik tanpa auth. Living dimask kecuali include_living. */
  async getPublicSnapshot(slug: string) {
    if (!slug || slug.length < 8) {
      throw new ValidationError([{ field: 'slug', message: 'Slug tautan tidak valid.' }]);
    }
    const share = await this.repo.findPublicShareBySlug(slug);
    if (!share) {
      throw new NotFoundError('SHARE_NOT_FOUND', 'Tautan publik tidak ditemukan.');
    }
    const graph = await this.repo.loadActiveGraph(share.treeId);
    if (!graph) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    const includeLiving = share.includeLiving === 1;
    const masked = maskPublicGraph(graph, includeLiving);
    return {
      title: graph.tree.title,
      include_living: includeLiving,
      rev_at_publish: share.revAtPublish,
      ...masked,
    };
  }

  private publicUrl(slug: string): string {
    return `${this.publicBaseUrl}/id/bejelujur/public/${slug}`;
  }

  private async requireOwner(treeId: string, userId: string) {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    if (membership.role !== 'owner') {
      throw new ForbiddenError(
        'FORBIDDEN_ROLE',
        'Hanya pemilik yang bisa mengelola tautan publik.',
      );
    }
    return membership;
  }
}
