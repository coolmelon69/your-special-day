import type { WrappedTemplateCopy } from "../types/admin";

const isFullCopy = (copy: Partial<WrappedTemplateCopy>): copy is WrappedTemplateCopy =>
  Boolean(copy.intro && copy.receipt);

/**
 * A full save is the new document, so deleted keys stay deleted. A partial
 * save still fills untouched fields from the cached copy.
 */
export const nextWrappedCopyToPersist = (
  current: Partial<WrappedTemplateCopy> | null | undefined,
  incoming: Partial<WrappedTemplateCopy>,
): Partial<WrappedTemplateCopy> => (isFullCopy(incoming) ? incoming : { ...current, ...incoming });
