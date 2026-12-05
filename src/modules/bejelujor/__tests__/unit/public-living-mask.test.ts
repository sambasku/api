import { describe, expect, it } from 'vitest';
import {
  LIVING_MASK_LABEL,
  maskPublicGraph,
  type PublicGraphInput,
} from '../../domain/public-living-mask';

function graph(partial?: Partial<PublicGraphInput>): PublicGraphInput {
  return {
    persons: [
      {
        id: 'alive',
        name: 'Budi Hidup',
        given: 'Budi',
        surname: 'Hidup',
        prefix: null,
        suffix: null,
        nickname: 'Bud',
        sex: 'M',
        isLiving: 1,
        notes: 'rahasia',
      },
      {
        id: 'dead',
        name: 'Ali Almarhum',
        given: 'Ali',
        surname: 'Almarhum',
        prefix: null,
        suffix: null,
        nickname: null,
        sex: 'M',
        isLiving: 0,
        notes: 'ok',
      },
    ],
    families: [{ id: 'f1', partner1Id: 'alive', partner2Id: 'dead', relationStatus: null }],
    links: [{ familyId: 'f1', personId: 'alive', pedigree: 'birth', sortOrder: 0 }],
    events: [
      {
        id: 'e1',
        personId: 'alive',
        familyId: null,
        type: 'birt',
        dateText: '1990',
        dateKind: null,
        dateFrom: '1990-01-01',
        dateTo: null,
        place: 'Sambas',
      },
      {
        id: 'e2',
        personId: 'dead',
        familyId: null,
        type: 'deat',
        dateText: '1980',
        dateKind: null,
        dateFrom: '1980-01-01',
        dateTo: null,
        place: null,
      },
    ],
    appellations: [
      { id: 'a1', personId: 'alive', value: 'Pakcik', sortOrder: 0 },
      { id: 'a2', personId: 'dead', value: 'Datuk', sortOrder: 0 },
    ],
    personTitles: [
      {
        id: 't1',
        personId: 'alive',
        title: 'Datu muda',
        grantedBy: null,
        note: null,
        sortOrder: 0,
        dateText: null,
        dateKind: null,
        dateFrom: null,
        dateTo: null,
      },
      {
        id: 't2',
        personId: 'dead',
        title: 'Panglima',
        grantedBy: 'Sultan',
        note: null,
        sortOrder: 0,
        dateText: '1900',
        dateKind: 'about',
        dateFrom: '1900',
        dateTo: null,
      },
    ],
    clans: [
      { id: 'c1', name: 'Suku A' },
      { id: 'c2', name: 'Suku B' },
    ],
    personClans: [
      {
        id: 'pc1',
        personId: 'alive',
        clanId: 'c1',
        acquiredKind: 'birth',
        sortOrder: 0,
      },
      {
        id: 'pc2',
        personId: 'dead',
        clanId: 'c2',
        acquiredKind: 'marriage',
        sortOrder: 0,
      },
    ],
    ...partial,
  };
}

describe('maskPublicGraph', () => {
  it('mask living: nama diganti, event/petuturan/gelar living hilang, relasi tetap', () => {
    const out = maskPublicGraph(graph(), false);
    const alive = out.persons.find((p) => p.id === 'alive')!;
    expect(alive.name).toBe(LIVING_MASK_LABEL);
    expect(alive.given).toBeNull();
    expect(alive.notes).toBeNull();
    expect(alive.is_living).toBe(1);

    const dead = out.persons.find((p) => p.id === 'dead')!;
    expect(dead.name).toBe('Ali Almarhum');
    expect(dead.notes).toBe('ok');

    expect(out.events.map((e) => e.id)).toEqual(['e2']);
    expect(out.person_appellations.map((a) => a.id)).toEqual(['a2']);
    expect(out.person_titles.map((t) => t.id)).toEqual(['t2']);
    expect(out.clans.map((c) => c.id).sort()).toEqual(['c1', 'c2']);
    expect(out.person_clans.map((pc) => pc.id)).toEqual(['pc2']);
    expect(out.families).toHaveLength(1);
    expect(out.family_children).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain('Budi Hidup');
    expect(JSON.stringify(out)).not.toContain('rahasia');
    expect(JSON.stringify(out)).not.toContain('1990');
    expect(JSON.stringify(out)).not.toContain('Datu muda');
  });

  it('include_living true: data living utuh', () => {
    const out = maskPublicGraph(graph(), true);
    expect(out.persons.find((p) => p.id === 'alive')?.name).toBe('Budi Hidup');
    expect(out.events.map((e) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(out.person_appellations).toHaveLength(2);
    expect(out.person_titles).toHaveLength(2);
    expect(out.clans).toHaveLength(2);
    expect(out.person_clans).toHaveLength(2);
  });
});
