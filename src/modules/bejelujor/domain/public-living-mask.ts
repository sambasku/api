/** Label pengganti identitas orang yang masih hidup (mask publik). */
export const LIVING_MASK_LABEL = '[Masih hidup]';

export type PublicPersonRow = {
  id: string;
  name: string | null;
  given: string | null;
  surname: string | null;
  prefix: string | null;
  suffix: string | null;
  nickname: string | null;
  sex: string;
  is_living: number | null;
  notes: string | null;
};

export type PublicEventRow = {
  id: string;
  person_id: string | null;
  family_id: string | null;
  type: string;
  title: string | null;
  date_text: string | null;
  date_kind: string | null;
  date_from: string | null;
  date_to: string | null;
  place: string | null;
};

export type PublicAppellationRow = {
  id: string;
  person_id: string;
  value: string;
  sort_order: number;
};

export type PublicPersonTitleRow = {
  id: string;
  person_id: string;
  title: string;
  granted_by: string | null;
  note: string | null;
  sort_order: number;
  date_text: string | null;
  date_kind: string | null;
  date_from: string | null;
  date_to: string | null;
};

export type PublicClanRow = {
  id: string;
  name: string;
};

export type PublicPersonClanRow = {
  id: string;
  person_id: string;
  clan_id: string;
  acquired_kind: string;
  sort_order: number;
};

export type PublicFamilyRow = {
  id: string;
  partner1_id: string | null;
  partner2_id: string | null;
  relation_status: string | null;
  marriage_kind: string | null;
};

export type PublicChildLink = {
  family_id: string;
  person_id: string;
  pedigree: string;
  sort_order: number;
};

export type PublicGraphInput = {
  persons: Array<{
    id: string;
    name: string | null;
    given: string | null;
    surname: string | null;
    prefix: string | null;
    suffix: string | null;
    nickname: string | null;
    sex: string;
    isLiving: number | null;
    notes: string | null;
  }>;
  families: Array<{
    id: string;
    partner1Id: string | null;
    partner2Id: string | null;
    relationStatus: string | null;
    marriageKind?: string | null;
  }>;
  links: Array<{
    familyId: string;
    personId: string;
    pedigree: string;
    sortOrder: number;
  }>;
  events: Array<{
    id: string;
    personId: string | null;
    familyId: string | null;
    type: string;
    title?: string | null;
    dateText: string | null;
    dateKind: string | null;
    dateFrom: string | null;
    dateTo: string | null;
    place: string | null;
  }>;
  appellations: Array<{
    id: string;
    personId: string;
    value: string;
    sortOrder: number;
  }>;
  personTitles?: Array<{
    id: string;
    personId: string;
    title: string;
    grantedBy: string | null;
    note: string | null;
    sortOrder: number;
    dateText: string | null;
    dateKind: string | null;
    dateFrom: string | null;
    dateTo: string | null;
  }>;
  clans?: Array<{
    id: string;
    name: string;
  }>;
  personClans?: Array<{
    id: string;
    personId: string;
    clanId: string;
    acquiredKind: string;
    sortOrder: number;
  }>;
};

function isLivingFlag(v: number | null | undefined): boolean {
  return v === 1;
}

/** Mask living di server: nama diganti, event/petuturan living dibuang. Relasi tetap. */
export function maskPublicGraph(
  graph: PublicGraphInput,
  includeLiving: boolean,
): {
  persons: PublicPersonRow[];
  families: PublicFamilyRow[];
  family_children: PublicChildLink[];
  events: PublicEventRow[];
  person_appellations: PublicAppellationRow[];
  person_titles: PublicPersonTitleRow[];
  clans: PublicClanRow[];
  person_clans: PublicPersonClanRow[];
} {
  const livingIds = new Set<string>();
  for (const p of graph.persons) {
    if (isLivingFlag(p.isLiving)) livingIds.add(p.id);
  }

  const persons: PublicPersonRow[] = graph.persons.map((p) => {
    const living = !includeLiving && livingIds.has(p.id);
    if (!living) {
      return {
        id: p.id,
        name: p.name,
        given: p.given,
        surname: p.surname,
        prefix: p.prefix,
        suffix: p.suffix,
        nickname: p.nickname,
        sex: p.sex,
        is_living: p.isLiving,
        notes: p.notes,
      };
    }
    return {
      id: p.id,
      name: LIVING_MASK_LABEL,
      given: null,
      surname: null,
      prefix: null,
      suffix: null,
      nickname: null,
      sex: p.sex,
      is_living: 1,
      notes: null,
    };
  });

  const events: PublicEventRow[] = [];
  for (const e of graph.events) {
    if (!includeLiving && e.personId && livingIds.has(e.personId)) continue;
    events.push({
      id: e.id,
      person_id: e.personId,
      family_id: e.familyId,
      type: e.type,
      title: e.title ?? null,
      date_text: e.dateText,
      date_kind: e.dateKind,
      date_from: e.dateFrom,
      date_to: e.dateTo,
      place: e.place,
    });
  }

  const person_appellations: PublicAppellationRow[] = [];
  for (const a of graph.appellations) {
    if (!includeLiving && livingIds.has(a.personId)) continue;
    person_appellations.push({
      id: a.id,
      person_id: a.personId,
      value: a.value,
      sort_order: a.sortOrder,
    });
  }

  const person_titles: PublicPersonTitleRow[] = [];
  for (const t of graph.personTitles ?? []) {
    if (!includeLiving && livingIds.has(t.personId)) continue;
    person_titles.push({
      id: t.id,
      person_id: t.personId,
      title: t.title,
      granted_by: t.grantedBy,
      note: t.note,
      sort_order: t.sortOrder,
      date_text: t.dateText,
      date_kind: t.dateKind,
      date_from: t.dateFrom,
      date_to: t.dateTo,
    });
  }

  // Katalog marga: semua non-deleted (nama katalog bukan identitas orang).
  const clans: PublicClanRow[] = (graph.clans ?? []).map((c) => ({
    id: c.id,
    name: c.name,
  }));

  const person_clans: PublicPersonClanRow[] = [];
  for (const pc of graph.personClans ?? []) {
    if (!includeLiving && livingIds.has(pc.personId)) continue;
    person_clans.push({
      id: pc.id,
      person_id: pc.personId,
      clan_id: pc.clanId,
      acquired_kind: pc.acquiredKind,
      sort_order: pc.sortOrder,
    });
  }

  return {
    persons,
    families: graph.families.map((f) => ({
      id: f.id,
      partner1_id: f.partner1Id,
      partner2_id: f.partner2Id,
      relation_status: f.relationStatus,
      marriage_kind: f.marriageKind ?? null,
    })),
    family_children: graph.links.map((l) => ({
      family_id: l.familyId,
      person_id: l.personId,
      pedigree: l.pedigree,
      sort_order: l.sortOrder,
    })),
    events,
    person_appellations,
    person_titles,
    clans,
    person_clans,
  };
}
