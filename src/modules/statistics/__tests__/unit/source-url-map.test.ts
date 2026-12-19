import { describe, expect, it } from 'vitest';
import {
  parseSourceUrlMapField,
  resolveVendorIdFromSourceUrlMap,
} from '../../domain/source-url-map';

const JAWAI = '01MD5DDYS01C644Q05XNSF9J9G';

describe('source-url-map', () => {
  it('parse valid map', () => {
    const m = parseSourceUrlMapField([
      { localId: JAWAI, to: 'asdadasasd' },
    ]);
    expect(m).toEqual([{ localId: JAWAI, to: 'asdadasasd' }]);
  });

  it('tolak localId duplikat', () => {
    expect(
      parseSourceUrlMapField([
        { localId: JAWAI, to: 'a' },
        { localId: JAWAI, to: 'b' },
      ]),
    ).toBeNull();
  });

  it('resolve by region id', () => {
    const map = parseSourceUrlMapField([
      { localId: JAWAI, to: 'vendor-jawai' },
    ]);
    expect(resolveVendorIdFromSourceUrlMap(map ?? undefined, JAWAI)).toBe('vendor-jawai');
    expect(resolveVendorIdFromSourceUrlMap(map ?? undefined, '01OTHER0000000000000001')).toBeNull();
  });
});