import { describe, expect, it } from 'vitest';
import {
  applyStatisticUrlTemplate,
  listStatisticUrlPlaceholders,
  resolveStatisticUrlField,
  STATISTIC_URL_PROBE_CONTEXT,
  validateStatisticUrlField,
} from '../../domain/statistic-url-template';

describe('statistic-url-template', () => {
  it('substitusi name (encode), slug (mentah), code', () => {
    const out = applyStatisticUrlTemplate(
      'https://ex.test/{slug}/view/{name}?c={code}',
      {
        name: 'Selakau Timur',
        slug: 'selakau-timur',
        code: '61.01',
        idWilayah: 'vendor-id-1',
      },
    );
    expect(out).toBe(
      'https://ex.test/selakau-timur/view/Selakau%20Timur?c=61.01',
    );
  });

  it('tanpa placeholder lewat mentah', () => {
    const url = 'https://opendata.sambas.go.id/json/94';
    expect(resolveStatisticUrlField(url, STATISTIC_URL_PROBE_CONTEXT)).toBe(url);
  });

  it('validasi tolak placeholder asing', () => {
    const r = validateStatisticUrlField('https://ex.test/{kecamatanName}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('kecamatanName');
  });

  it('validasi terima template https', () => {
    expect(
      validateStatisticUrlField('https://opendata.sambas.go.id/json/view/{name}').ok,
    ).toBe(true);
  });

  it('list placeholder unik', () => {
    expect(
      listStatisticUrlPlaceholders('{name}-{name}-{slug}').sort(),
    ).toEqual(['name', 'slug']);
  });
});