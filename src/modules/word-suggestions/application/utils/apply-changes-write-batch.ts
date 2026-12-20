/**
 * Helper batch tulis approve usulan (#143 #8) - kurangi roundtrip single-writer.
 * Pure: mudah di-unit-test tanpa DB.
 */

/** Kategori yang belum aktif di kata (skip yang sudah ada). */
export function categoryIdsMissingFrom(
  requested: string[],
  existingActive: Iterable<string>,
): string[] {
  const have = new Set(existingActive);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of requested) {
    if (!id || have.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Varian add: dedupe form (case-insensitive), skip form = lemma. */
export function variantFormsToInsert(
  variants: { form: string; variantType?: string; dialectId?: string | null }[],
  lemma: string,
): { form: string; variantType: string; dialectId: string | null }[] {
  const lemmaLower = lemma.toLowerCase();
  const seen = new Set<string>();
  const out: { form: string; variantType: string; dialectId: string | null }[] = [];
  for (const v of variants) {
    const form = v.form.trim();
    if (!form) continue;
    const key = form.toLowerCase();
    if (key === lemmaLower || seen.has(key)) continue;
    seen.add(key);
    out.push({
      form,
      variantType: v.variantType ?? 'alternative',
      dialectId: v.dialectId ?? null,
    });
  }
  return out;
}
