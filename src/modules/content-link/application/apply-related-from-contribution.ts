import type { ContentLinkKind, ContentLinkRef } from '../domain/content-link';
import type { ReplaceContentLinksUseCase } from './content-link.use-cases';

export type ApplyRelatedFromContributionInput = {
  anchorKind: ContentLinkKind;
  anchorId: string;
  related: ContentLinkRef[] | undefined;
  createdBy: string | null;
};

/** `related === undefined` → no-op; array (termasuk []) → replace-set. */
export async function applyRelatedFromContribution(
  replace: ReplaceContentLinksUseCase,
  input: ApplyRelatedFromContributionInput,
): Promise<void> {
  if (input.related === undefined) return;
  await replace.execute({
    anchor: { kind: input.anchorKind, id: input.anchorId },
    related: input.related,
    createdBy: input.createdBy,
  });
}