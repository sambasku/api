import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../application/utils/suggestion-category-shape', () => ({
  checkSuggestionCategoryShape: () => [],
}));

import { WordSuggestionController } from '../../presentation/v1/word-suggestions.controller';

function build(status: 'pending' | 'approved', notify: ReturnType<typeof vi.fn>) {
  const ULID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
  const repository = {
    createSuggestion: vi.fn().mockResolvedValue({
      id: ULID,
      wordId: ULID,
      wordLemma: 'sambas',
      status,
      createdAt: new Date(),
    }),
  };
  const controller = new WordSuggestionController({
    repository: repository as never,
    groupNotifier: { notify } as never,
  });
  const c = { json: (body: unknown, code: number) => ({ body, code }) };
  const body = { reason_code: 'typo', proposed_changes: { lemma: 'sambas' } };
  return () => controller.createSuggestion(c as never, body as never, 'U1', 'W1');
}

describe('WordSuggestionController.createSuggestion - kabar grup WA', () => {
  it('pending: kirim kabar grup; gagal kirim tidak membatalkan usulan', async () => {
    const notify = vi.fn().mockRejectedValue(new Error('wa down'));
    const res = (await build('pending', notify)()) as unknown as { code: number };
    expect(res.code).toBe(201);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ jenis: 'Usul edit kata', name: 'sambas', eventKey: 'word_suggestion_submitted' }),
    );
  });

  it('approved (self-apply verifikator): tidak kirim kabar grup', async () => {
    const notify = vi.fn();
    await build('approved', notify)();
    expect(notify).not.toHaveBeenCalled();
  });
});
