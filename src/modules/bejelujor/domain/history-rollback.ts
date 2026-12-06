import { generateId } from '@/shared/utils/ulid';
import type { OpEntity, SyncOp } from './ops';
import { OP_FIELDS } from './ops';

type OpFieldMap = NonNullable<SyncOp['fields']>;

export interface HistoryWireItem {
  id: string;
  entity: OpEntity;
  entity_id: string;
  rev: number;
  op: 'create' | 'update' | 'delete';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  actor_user_id: string;
  at: string;
}

/** Ambil hanya kolom yang boleh di op fields (tipe wire sync). */
function pickFields(entity: OpEntity, row: Record<string, unknown> | null): OpFieldMap {
  if (!row) return {};
  const allowed = OP_FIELDS[entity] as readonly string[];
  const out: OpFieldMap = {};
  for (const key of allowed) {
    if (!(key in row)) continue;
    const v = row[key];
    if (typeof v === 'string' || typeof v === 'number' || v === null) {
      out[key] = v;
    }
  }
  return out;
}

/**
 * Satu op reverse dari entri history. Caller push lewat jalur normal.
 * Create → delete; delete/update → upsert dari before.
 */
export function reverseOpFromHistory(item: HistoryWireItem, baseRev: number): SyncOp | null {
  const entity = item.entity;
  const idParts =
    entity === 'family_child'
      ? (() => {
          const [family_id, person_id] = item.entity_id.split('|');
          if (!family_id || !person_id) return null;
          return { family_id, person_id };
        })()
      : { id: item.entity_id };

  if (!idParts) return null;

  if (item.op === 'create') {
    return {
      op_id: generateId(),
      entity,
      action: 'delete',
      base_rev: baseRev,
      ...idParts,
    };
  }

  const fields = pickFields(entity, item.before);
  if (entity === 'tree' && typeof fields.title !== 'string') return null;
  if (entity !== 'tree' && Object.keys(fields).length === 0 && item.op === 'update') return null;

  return {
    op_id: generateId(),
    entity,
    action: 'upsert',
    base_rev: baseRev,
    fields,
    ...idParts,
  };
}
