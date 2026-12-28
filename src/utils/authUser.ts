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

/**
 * Who this browser has saved as signed in, read straight from Supabase's own
 * entry. Known at once and with no signal, so a page can open on the right
 * person's things. It proves nothing: the database checks every request.
 */
export const savedAccount = <U extends { id: string }>(
  store: Pick<Storage, "getItem"> | null,
  key: string,
): U | null => {
  try {
    const saved = JSON.parse(store?.getItem(key) || "null");
    return saved?.refresh_token && typeof saved.user?.id === "string" ? saved.user : null;
  } catch {
    return null;
  }
};
