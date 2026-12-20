import { NotFoundError } from '@/shared/errors/app-error';
import type { WordDetail } from '../../domain/entities/word.entity';
import type { WordRepository } from '../../domain/repositories/word.repository';
import {
  filterMeaningsForPublicDetail,
  isVerifierRole,
  publicReadGate,
} from '../utils/resolve-publication';

/** Detail kata berdasarkan lemma - pendukung URL publik /words/<lemma>. */
export class GetWordByLemmaUseCase {
  constructor(private readonly wordRepo: WordRepository) {}

  async execute(
    lemma: string,
    opts?: {
      viewerRoles?: string[];
      focusMeaningId?: string;
      includeUnverified?: boolean;
    },
  ): Promise<WordDetail> {
    // Resolusi lemma + detail (+ karya/content_links edges) dalam 2 batch
    // Turso (api#142 #6). Homonim & gate published ditangani repository.
    const gate = publicReadGate(opts?.viewerRoles);
    const detail = await this.wordRepo.findPublishedDetailByLemma(lemma, {
      statuses: gate.statuses,
    });
    if (!detail) {
      throw new NotFoundError('WORD_NOT_FOUND', 'Kata dengan lemma tersebut tidak ditemukan');
    }
    detail.meanings = filterMeaningsForPublicDetail(detail.meanings ?? [], {
      viewerIsVerifier: Boolean(opts?.viewerRoles && isVerifierRole(opts.viewerRoles)),
      includeUnverified: opts?.includeUnverified === true,
      focusMeaningId: opts?.focusMeaningId,
    });
    return detail;
  }
}
