import { describe, it, expect } from 'vitest';
import {
  buildDisplayChanges,
  collectAreaRegionIds,
  type RegionLabel,
} from '../../domain/entity-change';

describe('buildDisplayChanges (#408)', () => {
  it('resolves area regionId|villageId ke nama desa dan kecamatan', () => {
    const oldData = { area: 'reg_1|vil_1' };
    const newData = { area: 'reg_2|vil_2' };
    expect(collectAreaRegionIds([{ oldData, newData }]).sort()).toEqual([
      'reg_1',
      'reg_2',
      'vil_1',
      'vil_2',
    ]);

    const names = new Map<string, RegionLabel>([
      ['reg_1', { name: 'Sambas', type: 'kecamatan' }],
      ['vil_1', { name: 'Durian', type: 'desa' }],
      ['reg_2', { name: 'Tebas', type: 'kecamatan' }],
      ['vil_2', { name: 'Makrampai', type: 'desa' }],
    ]);

    const changes = buildDisplayChanges('place', oldData, newData, names);
    expect(changes).toEqual([
      expect.objectContaining({
        field: 'area',
        label: 'Wilayah',
        changeKind: 'updated',
        displayOld: 'Durian, Kec. Sambas',
        displayNew: 'Makrampai, Kec. Tebas',
      }),
    ]);
  });

  it('fallback aman jika id wilayah tidak ditemukan (tanpa Sebelumnya/Diperbarui)', () => {
    const changes = buildDisplayChanges(
      'place',
      { area: 'reg_missing|' },
      { area: 'reg_other|' },
      new Map(),
    );
    expect(changes).toEqual([
      expect.objectContaining({
        field: 'area',
        changeKind: 'media_updated',
        displayOld: '-',
        displayNew: 'Wilayah diperbarui',
      }),
    ]);
  });

  it('field media opaque (logo/cover) kirim keterangan jelas tanpa Sebelumnya', () => {
    const updated = buildDisplayChanges(
      'community',
      { logo: 'https://old.png' },
      { logo: 'https://new.png' },
    );
    expect(updated[0]).toMatchObject({
      field: 'logo',
      changeKind: 'media_updated',
      displayOld: '-',
      displayNew: 'Logo diperbarui',
    });

    const added = buildDisplayChanges('community', { cover: null }, { cover: 'https://c.png' });
    expect(added[0]).toMatchObject({
      field: 'cover',
      changeKind: 'added',
      displayOld: '-',
      displayNew: 'Sampul ditambahkan',
    });

    const articleBody = buildDisplayChanges(
      'article',
      { body_md_len: 10, title: 'Lama' },
      { body_md_len: 40, title: 'Baru' },
    );
    expect(articleBody).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'title',
          changeKind: 'updated',
          displayOld: 'Lama',
          displayNew: 'Baru',
        }),
        expect.objectContaining({
          field: 'body_md_len',
          changeKind: 'media_updated',
          displayOld: '-',
          displayNew: 'Isi artikel diperbarui',
        }),
      ]),
    );

    const removed = buildDisplayChanges('community', { logo: 'https://old.png' }, { logo: null });
    expect(removed[0]).toMatchObject({
      field: 'logo',
      changeKind: 'removed',
      displayOld: '-',
      displayNew: 'Logo dihapus',
    });
  });
});
