import type { ChangeKind } from '@/modules/change-history/domain/entity-change';
import type { ProposedChanges } from '../domain/entities/word-suggestion.entity';
import type { ChangeRecord } from '../domain/repositories/word-suggestion.repository';

const WORD_STATUS_LABELS: Record<string, string> = {
  published: 'Tayang',
  pending: 'Menunggu',
  rejected: 'Ditolak',
  draft: 'Draf',
  archived: 'Diarsipkan',
  restricted: 'Dibatasi',
  unpublished: 'Tidak tayang',
};

const WORD_TYPE_LABELS: Record<string, string> = {
  word: 'Kata',
  idiom: 'Idiom',
  peribahasa: 'Peribahasa',
  ungkapan: 'Ungkapan',
  root: 'Kata dasar',
  affixed: 'Kata berimbuhan',
  compound: 'Kata majemuk',
  reduplicated: 'Kata ulang',
  phrase: 'Frasa',
};

const USAGE_LABEL_NAMES: Record<string, string> = {
  kasar: 'Kasar',
  halus: 'Halus',
  kiasan: 'Kiasan',
  arkais: 'Arkais',
  slang: 'Slang',
  formal: 'Formal',
  informal: 'Informal',
};

interface BaselineMeaning {
  id?: string;
  definition?: string | null;
  wordClassId?: string | null;
  translations?: Array<{ translationText?: string | null; translation_text?: string | null }>;
}

interface BaselineExample {
  id?: string;
  sourceSentence?: string | null;
  targetSentence?: string | null;
}

interface BaselinePronunciation {
  id?: string;
  value?: string | null;
}

export interface SuggestionBaseline {
  meanings?: BaselineMeaning[];
  examples?: BaselineExample[];
  pronunciations?: BaselinePronunciation[];
}

function truncateContext(text: string, max = 48): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

function meaningContextLabel(m: BaselineMeaning | undefined): string | null {
  if (!m) return null;
  const def = m.definition?.trim();
  if (def) return `Arti: ${truncateContext(def)}`;
  const tr = m.translations
    ?.map((t) => (t.translationText ?? t.translation_text ?? '').trim())
    .find(Boolean);
  if (tr) return `Arti: ${truncateContext(tr)}`;
  return null;
}

function formatUsageLabel(code: string): string {
  return USAGE_LABEL_NAMES[code.trim().toLowerCase()] ?? code.trim();
}

function formatAuditCollection(field: string, obj: Record<string, unknown>): string | null {
  const f = field.toLowerCase();
  if (f === 'groups') {
    const parts: string[] = [];
    const joined = Array.isArray(obj.joined) ? obj.joined : [];
    const created = Array.isArray(obj.created) ? obj.created : [];
    const left = Array.isArray(obj.left) ? obj.left : [];
    const pickNames = (arr: unknown[]) =>
      arr
        .map((item) =>
          item && typeof item === 'object' && typeof (item as Record<string, unknown>).name === 'string'
            ? ((item as Record<string, unknown>).name as string).trim()
            : '',
        )
        .filter(Boolean);
    const jNames = pickNames(joined);
    const cNames = pickNames(created);
    const lNames = pickNames(left);
    if (jNames.length) parts.push(`Gabung: ${jNames.join(', ')}`);
    else if (joined.length) parts.push(`Gabung ${joined.length} kelompok`);
    if (cNames.length) parts.push(`Buat: ${cNames.join(', ')}`);
    else if (created.length) parts.push(`Buat ${created.length} kelompok`);
    if (lNames.length) parts.push(`Keluar: ${lNames.join(', ')}`);
    else if (left.length) parts.push(`Keluar ${left.length} kelompok`);
    return parts.length > 0 ? parts.join(' | ') : null;
  }

  const added = Array.isArray(obj.added) ? obj.added : [];
  const removed = Array.isArray(obj.removed) ? obj.removed : [];
  const setPrimary = Array.isArray(obj.set_primary) ? obj.set_primary : [];
  if (added.length === 0 && removed.length === 0 && setPrimary.length === 0) return null;

  const extractLabels = (arr: unknown[]): string[] =>
    arr
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (!item || typeof item !== 'object') return '';
        const rec = item as Record<string, unknown>;
        for (const key of ['form', 'lemma', 'targetLemma', 'target_lemma', 'name']) {
          if (typeof rec[key] === 'string' && (rec[key] as string).trim()) {
            return (rec[key] as string).trim();
          }
        }
        return '';
      })
      .filter(Boolean);

  const parts: string[] = [];
  if (added.length > 0) {
    const labels = extractLabels(added);
    parts.push(labels.length > 0 ? `Ditambah: ${labels.join(', ')}` : `Ditambah ${added.length}`);
  }
  if (removed.length > 0) {
    const labels = extractLabels(removed);
    parts.push(labels.length > 0 ? `Dihapus: ${labels.join(', ')}` : `Dihapus ${removed.length}`);
  }
  if (setPrimary.length > 0) {
    parts.push(`Dijadikan utama ${setPrimary.length}`);
  }
  return parts.join(' | ');
}

/** Format nilai mentah audit kata agar terbaca manusia. */
export function formatWordAuditValue(field: string, val: unknown): string {
  if (val === null || val === undefined) return '-';
  const f = field.trim().toLowerCase();

  if (f === 'status' && typeof val === 'string') {
    return WORD_STATUS_LABELS[val.toLowerCase()] ?? val;
  }
  if (f === 'word_type' && typeof val === 'string') {
    return WORD_TYPE_LABELS[val.toLowerCase()] ?? val;
  }
  if (f === 'is_verified' && typeof val === 'boolean') {
    return val ? 'Terverifikasi' : 'Belum diverifikasi';
  }
  if ((f === 'usagelabels' || f === 'usage_labels') && Array.isArray(val)) {
    const labels = val
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map(formatUsageLabel);
    return labels.length > 0 ? labels.join(', ') : '-';
  }

  if (typeof val === 'string') return val.trim() === '' ? '-' : val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);

  if (Array.isArray(val)) {
    const strings = val
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          for (const key of ['lemma', 'form', 'name', 'definition', 'translation_text']) {
            if (typeof rec[key] === 'string' && (rec[key] as string).trim()) {
              return (rec[key] as string).trim();
            }
          }
        }
        return '';
      })
      .filter(Boolean);
    if (strings.length > 0) return strings.join(', ');
    return val.length === 0 ? '-' : `${val.length} item`;
  }

  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const collectionText = formatAuditCollection(f, obj);
    if (collectionText) return collectionText;
    if (typeof obj.lemma === 'string') return obj.lemma;
    if (typeof obj.translation_text === 'string') return obj.translation_text;
    if (typeof obj.definition === 'string') return obj.definition;
    return JSON.stringify(val);
  }
  return String(val);
}

/** Tentukan jenis perubahan dari displayOld/displayNew. */
export function inferChangeKind(displayOld: string, displayNew: string): ChangeKind {
  const hasOld = displayOld.trim() !== '' && displayOld.trim() !== '-';
  const hasNew = displayNew.trim() !== '' && displayNew.trim() !== '-';
  if (!hasOld && hasNew) return 'added';
  if (hasOld && !hasNew) return 'removed';
  return 'updated';
}

/** Ekstrak konteks untuk baris audit anak (meaning, example, pronunciation). */
export function extractChildContext(
  entity: string,
  oldData: unknown,
  newData: unknown,
): string | null {
  const n = (newData ?? {}) as Record<string, unknown>;
  const o = (oldData ?? {}) as Record<string, unknown>;
  if (entity === 'meaning') {
    const def = (typeof n.definition === 'string' && n.definition.trim())
      || (typeof o.definition === 'string' && o.definition.trim());
    if (def) return `Arti: ${truncateContext(def)}`;
    const tr = (typeof n.translation_text === 'string' && n.translation_text.trim())
      || (typeof o.translation_text === 'string' && o.translation_text.trim());
    if (tr) return `Arti: ${truncateContext(tr)}`;
  }
  if (entity === 'example') {
    const src = (typeof n.source_sentence === 'string' && n.source_sentence.trim())
      || (typeof o.source_sentence === 'string' && o.source_sentence.trim());
    if (src) return `Contoh: ${truncateContext(src)}`;
  }
  return null;
}

/** Cari konteks arti untuk perubahan word_class dari baselineSnapshot. */
export function wordClassContextFromSuggestion(
  proposed: ProposedChanges,
  baseline: SuggestionBaseline | null | undefined,
): string | null {
  const byId = new Map((baseline?.meanings ?? []).filter((m) => m.id).map((m) => [m.id!, m]));
  for (const m of proposed.meanings ?? []) {
    if (m.wordClassId === undefined) continue;
    const base = m.meaningId ? byId.get(m.meaningId) : undefined;
    const ctx = meaningContextLabel(base);
    if (ctx) return ctx;
    if (m.definition?.trim()) return `Arti: ${truncateContext(m.definition)}`;
  }
  return null;
}

/**
 * Ekstrak perubahan detail dari `wordEditSuggestions` (`proposedChanges` +
 * `baselineSnapshot`) yang tidak ditulis satu per satu ke `audit_logs`
 * (makna, contoh, pelafalan, label penggunaan).
 */
export function extractSuggestionDetailChanges(
  proposed: ProposedChanges,
  baseline: SuggestionBaseline | null | undefined,
  existingFields: ReadonlySet<string>,
): ChangeRecord[] {
  const out: ChangeRecord[] = [];
  const meaningsById = new Map(
    (baseline?.meanings ?? []).filter((m) => m.id).map((m) => [m.id!, m]),
  );

  for (const m of proposed.meanings ?? []) {
    const base = m.meaningId ? meaningsById.get(m.meaningId) : undefined;
    const ctx = meaningContextLabel(base);

    if (m.action === 'add') {
      const def = m.definition?.trim();
      const trs = (m.translations ?? []).map((t) => t.translationText.trim()).filter(Boolean);
      if (def) {
        out.push({
          entity: 'meaning',
          field: 'definition',
          context: trs.length > 0 ? `Terjemahan: ${truncateContext(trs.join(', '))}` : null,
          changeKind: 'added',
          oldValue: null,
          newValue: def,
          displayOld: '-',
          displayNew: def,
        });
      }
      if (trs.length > 0) {
        out.push({
          entity: 'meaning',
          field: 'translation_text',
          context: def ? `Arti: ${truncateContext(def)}` : null,
          changeKind: 'added',
          oldValue: null,
          newValue: trs.join(', '),
          displayOld: '-',
          displayNew: trs.join(', '),
        });
      }
      continue;
    }

    if (m.action === 'delete') {
      const oldDef = base?.definition?.trim();
      if (oldDef) {
        out.push({
          entity: 'meaning',
          field: 'definition',
          changeKind: 'removed',
          oldValue: oldDef,
          newValue: null,
          displayOld: oldDef,
          displayNew: '-',
        });
      }
      continue;
    }

    if (m.action === 'update') {
      const newDef = m.definition?.trim();
      const oldDef = base?.definition?.trim() ?? null;
      if (newDef && newDef !== oldDef) {
        out.push({
          entity: 'meaning',
          field: 'definition',
          context: oldDef ? null : ctx,
          changeKind: oldDef ? 'updated' : 'added',
          oldValue: oldDef,
          newValue: newDef,
          displayOld: oldDef ?? '-',
          displayNew: newDef,
        });
      }
      const newTrs = (m.translations ?? []).map((t) => t.translationText.trim()).filter(Boolean);
      if (newTrs.length > 0) {
        const oldTrs = (base?.translations ?? [])
          .map((t) => (t.translationText ?? t.translation_text ?? '').trim())
          .filter(Boolean);
        const oldText = oldTrs.length > 0 ? oldTrs.join(', ') : null;
        const newText = newTrs.join(', ');
        if (newText !== oldText) {
          out.push({
            entity: 'meaning',
            field: 'translation_text',
            context: ctx,
            changeKind: oldText ? 'updated' : 'added',
            oldValue: oldText,
            newValue: newText,
            displayOld: oldText ?? '-',
            displayNew: newText,
          });
        }
      }
    }
  }

  const examplesById = new Map(
    (baseline?.examples ?? []).filter((e) => e.id).map((e) => [e.id!, e]),
  );
  for (const ex of proposed.examples ?? []) {
    const base = examplesById.get(ex.exampleId);
    const oldSrc = base?.sourceSentence?.trim() ?? null;
    if (ex.action === 'delete') {
      if (oldSrc) {
        out.push({
          entity: 'example',
          field: 'source_sentence',
          changeKind: 'removed',
          oldValue: oldSrc,
          newValue: null,
          displayOld: oldSrc,
          displayNew: '-',
        });
      }
      continue;
    }
    const newSrc = ex.sourceSentence?.trim();
    if (newSrc && newSrc !== oldSrc) {
      out.push({
        entity: 'example',
        field: 'source_sentence',
        changeKind: oldSrc ? 'updated' : 'added',
        oldValue: oldSrc,
        newValue: newSrc,
        displayOld: oldSrc ?? '-',
        displayNew: newSrc,
      });
    }
  }

  const pronsById = new Map(
    (baseline?.pronunciations ?? []).filter((p) => p.id).map((p) => [p.id!, p]),
  );
  for (const pr of proposed.pronunciations ?? []) {
    const oldVal = pronsById.get(pr.pronunciationId)?.value?.trim() ?? null;
    const newVal = pr.value.trim();
    if (newVal && newVal !== oldVal) {
      out.push({
        entity: 'pronunciation',
        field: 'pronunciation',
        changeKind: oldVal ? 'updated' : 'added',
        oldValue: oldVal,
        newValue: newVal,
        displayOld: oldVal ?? '-',
        displayNew: newVal,
      });
    }
  }

  if (!existingFields.has('usage_labels') && !existingFields.has('usageLabels')) {
    const addedLabels = (proposed.usageLabelsToAdd ?? []).map(formatUsageLabel).filter(Boolean);
    const removedLabels = (proposed.usageLabelsToRemove ?? []).map(formatUsageLabel).filter(Boolean);
    if (addedLabels.length > 0) {
      out.push({
        entity: 'word',
        field: 'usage_labels',
        changeKind: 'added',
        oldValue: null,
        newValue: addedLabels,
        displayOld: '-',
        displayNew: addedLabels.join(', '),
      });
    }
    if (removedLabels.length > 0) {
      out.push({
        entity: 'word',
        field: 'usage_labels',
        changeKind: 'removed',
        oldValue: removedLabels,
        newValue: null,
        displayOld: removedLabels.join(', '),
        displayNew: '-',
      });
    }
  }

  return out;
}
