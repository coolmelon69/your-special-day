/**
 * Whether an error boundary's reset keys changed, so a crash on one page clears
 * itself once she moves to another. Compared item by item with Object.is, the
 * same rule React uses for effect dependencies.
 */
export const resetKeysChanged = (
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean => {
  if (prev === next) return false;
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return prev.some((value, i) => !Object.is(value, next[i]));
};
