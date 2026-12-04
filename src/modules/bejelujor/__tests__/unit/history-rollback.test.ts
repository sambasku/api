import { describe, expect, it } from 'vitest';
import { reverseOpFromHistory, type HistoryWireItem } from '../../domain/history-rollback';

describe('reverseOpFromHistory', () => {
  it('create → delete', () => {
    const item: HistoryWireItem = {
      id: 'h1',
      entity: 'person',
      entity_id: '01BJPERSON0000000000000001',
      rev: 2,
      op: 'create',
      before: null,
      after: { name: 'Baru' },
      actor_user_id: 'u1',
      at: '2026-12-04T00:00:00.000Z',
    };
    const op = reverseOpFromHistory(item, 2);
    expect(op).toMatchObject({
      entity: 'person',
      action: 'delete',
      id: '01BJPERSON0000000000000001',
      base_rev: 2,
    });
  });

  it('update → upsert dari before', () => {
    const item: HistoryWireItem = {
      id: 'h2',
      entity: 'person',
      entity_id: '01BJPERSON0000000000000001',
      rev: 3,
      op: 'update',
      before: { name: 'Lama', notes: 'n', sex: 'M' },
      after: { name: 'Baru', notes: 'n', sex: 'M' },
      actor_user_id: 'u1',
      at: '2026-12-04T00:00:00.000Z',
    };
    const op = reverseOpFromHistory(item, 3);
    expect(op?.action).toBe('upsert');
    expect(op?.fields).toMatchObject({ name: 'Lama', notes: 'n', sex: 'M' });
  });

  it('delete → upsert restore before', () => {
    const item: HistoryWireItem = {
      id: 'h3',
      entity: 'person',
      entity_id: '01BJPERSON0000000000000001',
      rev: 4,
      op: 'delete',
      before: { name: 'Y', sex: 'M', notes: null },
      after: null,
      actor_user_id: 'u1',
      at: '2026-12-04T00:00:00.000Z',
    };
    const op = reverseOpFromHistory(item, 4);
    expect(op?.action).toBe('upsert');
    expect(op?.fields?.name).toBe('Y');
  });
});
