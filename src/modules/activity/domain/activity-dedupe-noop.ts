/**
 * Apakah append dengan dedupeKey yang sudah ada boleh skip UPDATE
 * (hidden + payload sama → jangan tulis B-tree ulang).
 */
export function activityDedupeNeedsUpdate(
  existing: { hiddenAt: Date | null; payload: string | null },
  input: { hidden?: boolean; payload?: string | null },
): boolean {
  const wantHidden = Boolean(input.hidden);
  const isHidden = existing.hiddenAt != null;
  const payloadUnchanged =
    input.payload === undefined ||
    existing.payload === (input.payload ?? null);
  return wantHidden !== isHidden || !payloadUnchanged;
}
