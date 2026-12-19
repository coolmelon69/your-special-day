/**
 * Hands out a token per async run and answers whether a token is still the
 * newest. A slow run that finishes after a newer one started checks its token
 * and drops its result, so the screen never steps back to an older state.
 */
export const createLatestGate = () => {
  let latest = 0;
  return {
    next: (): number => ++latest,
    isLatest: (token: number): boolean => token === latest,
  };
};
