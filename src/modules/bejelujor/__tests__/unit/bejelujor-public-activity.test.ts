import { describe, expect, it, vi } from 'vitest';
import { BejelujorPublicService } from '../../application/bejelujor-public.service';
import type { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { LIVING_MASK_LABEL, maskPublicGraph } from '../../domain/public-living-mask';

describe('BejelujorPublicService analytics + mask', () => {
  it('createShare menulis bejelujor_tree_shared', async () => {
    const safe = vi.fn(async () => undefined);
    const repo = {
      findMembership: vi.fn(async () => ({
        treeId: 't1',
        title: 'Keluarga Uji',
        rev: 3,
        role: 'owner' as const,
      })),
      findTree: vi.fn(async () => ({
        id: 't1',
        ownerUserId: 'u1',
        rev: 3,
        deletedAt: null,
      })),
      insertPublicShare: vi.fn(async () => undefined),
    } as unknown as BejelujorSyncRepository;

    const service = new BejelujorPublicService({
      repo,
      activityEvents: { safe } as never,
      now: () => '2026-12-04T00:00:00.000Z',
    });

    const out = await service.createShare('u1', 't1', false);
    expect(out.include_living).toBe(false);
    expect(safe).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'bejelujor_tree_shared',
        actorId: 'u1',
        targetId: 't1',
      }),
    );
  });

  it('getPublicSnapshot tidak membocorkan nama living di JSON', async () => {
    const graph = {
      tree: { title: 'Uji', id: 't1', rev: 1 },
      persons: [
        {
          id: 'alive',
          name: 'RAHASIA_HIDUP',
          given: 'Rahasia',
          surname: 'Hidup',
          prefix: null,
          suffix: null,
          nickname: 'X',
          sex: 'M',
          isLiving: 1,
          notes: 'privat',
        },
      ],
      families: [],
      links: [],
      events: [
        {
          id: 'e1',
          personId: 'alive',
          familyId: null,
          type: 'birt',
          dateText: '2000',
          dateKind: null,
          dateFrom: '2000-01-01',
          dateTo: null,
          place: 'Sambas',
        },
      ],
      appellations: [],
      places: [],
    };
    const masked = maskPublicGraph(graph, false);
    const json = JSON.stringify(masked);
    expect(json).not.toContain('RAHASIA_HIDUP');
    expect(json).not.toContain('privat');
    expect(json).not.toContain('2000');
    expect(masked.persons[0]?.name).toBe(LIVING_MASK_LABEL);
  });
});
