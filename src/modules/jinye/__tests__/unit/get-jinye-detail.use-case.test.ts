import { describe, expect, it, vi } from 'vitest';
import { GetJinyeDetailUseCase } from '../../application/use-cases/get-jinye-detail.use-case';

const AUTHOR = '01JDAUTHOR00000000000000001';
const VIEWER = '01JDVIEWER0000000000000001';

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '01JDJINYE00000000000000001',
    userId: AUTHOR,
    status: 'published',
    ...overrides,
  };
}

describe('GetJinyeDetailUseCase block soft-404', () => {
  it('returns not found when viewer blocked author', async () => {
    const repo = {
      findById: vi.fn(async () => makeRow()),
      getPinnedJinyeId: vi.fn(async () => null),
    };
    const blocks = { isBlocked: vi.fn(async () => true) };
    const uc = new GetJinyeDetailUseCase(repo as never, blocks);
    await expect(
      uc.execute({ id: '01JDJINYE00000000000000001', viewerId: VIEWER }),
    ).rejects.toMatchObject({ errorCode: 'JINYE_NOT_FOUND' });
    expect(blocks.isBlocked).toHaveBeenCalledWith(VIEWER, AUTHOR);
    expect(repo.getPinnedJinyeId).not.toHaveBeenCalled();
  });

  it('returns detail when not blocked', async () => {
    const repo = {
      findById: vi.fn(async () => makeRow()),
      getPinnedJinyeId: vi.fn(async () => null),
    };
    const blocks = { isBlocked: vi.fn(async () => false) };
    const uc = new GetJinyeDetailUseCase(repo as never, blocks);
    const result = await uc.execute({
      id: '01JDJINYE00000000000000001',
      viewerId: VIEWER,
    });
    expect(result.id).toBe('01JDJINYE00000000000000001');
    expect(result.isPinned).toBe(false);
    expect(result.myAnswer).toBeNull();
  });

  it('attaches the viewer answer summary', async () => {
    const summary = {
      count: 2,
      verifiedCount: 1,
      pendingCount: 1,
      rejectedCount: 0,
    };
    const repo = {
      findById: vi.fn(async () => makeRow()),
      getPinnedJinyeId: vi.fn(async () => null),
      summarizeViewerAnswers: vi.fn(async () => summary),
    };
    const uc = new GetJinyeDetailUseCase(repo as never);
    const result = await uc.execute({
      id: '01JDJINYE00000000000000001',
      viewerId: VIEWER,
    });
    expect(result.myAnswer).toEqual(summary);
    expect(repo.summarizeViewerAnswers).toHaveBeenCalledWith({
      jinyeId: '01JDJINYE00000000000000001',
      userId: VIEWER,
    });
  });

  it('skips block check for admin', async () => {
    const repo = {
      findById: vi.fn(async () => makeRow()),
      getPinnedJinyeId: vi.fn(async () => null),
    };
    const blocks = { isBlocked: vi.fn(async () => true) };
    const uc = new GetJinyeDetailUseCase(repo as never, blocks);
    const result = await uc.execute({
      id: '01JDJINYE00000000000000001',
      viewerId: VIEWER,
      viewerIsAdmin: true,
    });
    expect(result.id).toBe('01JDJINYE00000000000000001');
    expect(blocks.isBlocked).not.toHaveBeenCalled();
  });

  it('returns not found when viewer muted author', async () => {
    const repo = {
      findById: vi.fn(async () => makeRow()),
      getPinnedJinyeId: vi.fn(async () => null),
    };
    const blocks = { isBlocked: vi.fn(async () => false) };
    const mutes = { isMuted: vi.fn(async () => true) };
    const uc = new GetJinyeDetailUseCase(repo as never, blocks, mutes);
    await expect(
      uc.execute({ id: '01JDJINYE00000000000000001', viewerId: VIEWER }),
    ).rejects.toMatchObject({ errorCode: 'JINYE_NOT_FOUND' });
    expect(mutes.isMuted).toHaveBeenCalledWith(VIEWER, AUTHOR);
  });
});
