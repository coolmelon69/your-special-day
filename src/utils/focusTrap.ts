/**
 * Where Tab should move focus inside a dialog with `count` focusable elements,
 * when the focused one is at `current` (-1 when focus is outside them).
 * Returns the index to focus, or null to let the browser move focus itself.
 */
export const nextTrapIndex = (count: number, current: number, shift: boolean): number | null => {
  if (count <= 0) return null;
  if (current < 0) return shift ? count - 1 : 0;
  if (shift && current === 0) return count - 1;
  if (!shift && current === count - 1) return 0;
  return null;
};

/** What counts as focusable for the trap. */
export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
