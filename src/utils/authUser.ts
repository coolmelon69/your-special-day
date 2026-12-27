/**
 * Supabase reports a new user object on every token refresh (about hourly),
 * even though the account hasn't changed. Everything keyed on the user object
 * reloaded each time and dropped check-ins that hadn't synced. Keeping the
 * same object for the same account makes a refresh a no-op.
 *
 * Client-free, so syncSafety.check.ts can run it under plain node.
 */
export const nextAuthUser = <U extends { id: string }>(previous: U | null, next: U | null): U | null => {
  if (previous && next && previous.id === next.id) return previous;
  return next;
};
