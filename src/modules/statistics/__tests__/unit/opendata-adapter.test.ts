import { describe, expect, it, vi } from 'vitest';
import { fetchOpendataSambasJsonV1 } from '../../infrastructure/opendata-sambas-json.adapter';

describe('fetchOpendataSambasJsonV1', () => {
  it('mengambil array data saat status 200', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 200,
          data: [
            {
              uraian: 'Selakau Timur',
              keterangan: 'Perempuan',
              jumlah: '6668',
              tahun: '2025',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const result = await fetchOpendataSambasJsonV1(
      'https://opendata.sambas.go.id/json/94',
      'data',
      fetchImpl,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.uraian).toBe('Selakau Timur');
    }
  });

  it('ENVELOPE_INVALID bila status body bukan 200', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 500, data: [] }), { status: 200 }),
    );
    const result = await fetchOpendataSambasJsonV1(
      'https://opendata.sambas.go.id/json/94',
      'data',
      fetchImpl,
    );
    expect(result).toEqual({ ok: false, reason: 'ENVELOPE_INVALID' });
  });

  it('UPSTREAM_DOWN bila HTTP gagal', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('nope', { status: 502 }));
    const result = await fetchOpendataSambasJsonV1(
      'https://opendata.sambas.go.id/json/94',
      'data',
      fetchImpl,
    );
    expect(result).toEqual({ ok: false, reason: 'UPSTREAM_DOWN' });
  });
});
