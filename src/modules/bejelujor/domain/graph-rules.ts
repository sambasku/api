// Aturan graph silsilah Bejelujor. Port dari
// mobile/lib/features/bejelujor/data/bejelujor_repository.dart (_linkSpouse,
// _linkChild) + mobile/lib/features/bejelujor/domain/bejelujor_graph_rules.dart.
// Kode error SAMA dengan mobile supaya pesan UI konsisten.
//
// State hanya berisi baris HIDUP (deleted_at null). Tombstone tidak ikut graph.

export type GraphRuleCode =
  | 'SELF_LINK'
  | 'PARENT_CYCLE'
  | 'PARENT_CHILD_MARRIAGE'
  | 'CHILD_OTHER_MARRIAGE';

export interface GraphFamily {
  id: string;
  partner1Id: string | null;
  partner2Id: string | null;
}

export interface GraphChildLink {
  familyId: string;
  personId: string;
}

export interface GraphState {
  families: Map<string, GraphFamily>;
  childLinks: GraphChildLink[];
}

export type GraphChange =
  | { kind: 'family'; familyId: string }
  | { kind: 'family_child'; familyId: string; personId: string };

function partnersOf(fam: GraphFamily): string[] {
  return [fam.partner1Id, fam.partner2Id].filter((id): id is string => !!id);
}

function parentsOfPerson(state: GraphState, personId: string): Set<string> {
  const parents = new Set<string>();
  for (const link of state.childLinks) {
    if (link.personId !== personId) continue;
    const fam = state.families.get(link.familyId);
    if (!fam) continue;
    for (const p of partnersOf(fam)) parents.add(p);
  }
  return parents;
}

function descendantsOf(state: GraphState, personId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const link of state.childLinks) {
    const fam = state.families.get(link.familyId);
    if (!fam) continue;
    for (const p of partnersOf(fam)) {
      const list = childrenByParent.get(p) ?? [];
      list.push(link.personId);
      childrenByParent.set(p, list);
    }
  }
  const seen = new Set<string>();
  const stack = [...(childrenByParent.get(personId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(childrenByParent.get(id) ?? []));
  }
  return seen;
}

function checkLink(
  state: GraphState,
  familyId: string,
  personId: string,
): GraphRuleCode | null {
  const fam = state.families.get(familyId);
  if (!fam) return null;
  const parents = partnersOf(fam);

  if (parents.includes(personId)) return 'SELF_LINK';

  // Orang tua tidak boleh keturunan anak itu sendiri.
  const descendants = descendantsOf(state, personId);
  if (parents.some((p) => descendants.has(p))) return 'PARENT_CYCLE';

  // Anak tidak boleh punya dua pasangan orang tua berbeda untuk satu orang tua
  // yang sama (sama seperti _linkChild di mobile).
  for (const link of state.childLinks) {
    if (link.personId !== personId || link.familyId === familyId) continue;
    const other = state.families.get(link.familyId);
    if (!other) continue;
    for (const p of parents) {
      if (!partnersOf(other).includes(p)) continue;
      const others = partnersOf(other).filter((id) => id !== p);
      if (others.length === 1 && !parents.includes(others[0]!)) {
        return 'CHILD_OTHER_MARRIAGE';
      }
    }
  }
  return null;
}

/**
 * Pelanggaran yang disebabkan SATU perubahan pada state gabungan.
 * Mengembalikan null kalau perubahan itu aman.
 */
export function findViolation(
  state: GraphState,
  change: GraphChange,
): GraphRuleCode | null {
  if (change.kind === 'family_child') {
    return checkLink(state, change.familyId, change.personId);
  }

  const fam = state.families.get(change.familyId);
  if (!fam) return null;
  const [a, b] = [fam.partner1Id, fam.partner2Id];
  if (a && b) {
    if (a === b) return 'SELF_LINK';
    if (parentsOfPerson(state, a).has(b) || parentsOfPerson(state, b).has(a)) {
      return 'PARENT_CHILD_MARRIAGE';
    }
  }
  for (const link of state.childLinks) {
    if (link.familyId !== fam.id) continue;
    const v = checkLink(state, fam.id, link.personId);
    if (v) return v;
  }
  return null;
}
