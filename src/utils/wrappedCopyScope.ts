/**
 * Per-couple Wrapped text, as pure functions (critical issue #2).
 *
 * The built-in /wrapped wording used to be one global row everyone could
 * rewrite. Now each couple (or solo account) has its own row in
 * `couple_wrapped_copy`, written only by the couple's setter (couples.owner_id).
 * See docs/per-couple-wrapped-text.md and
 * sql/2026-12-19-per-couple-wrapped-text.sql.
 *
 * Kept free of the Supabase client (like coupleScope.ts) so
 * `wrappedCopyScope.check.ts` runs the real functions under plain `node`.
 */

/** Same shape as `Scope` in coupleScope.ts, restated so this file has no imports. */
export type WrappedCopyScope = { coupleId: string | null; userId: string };

/** One candidate copy and when it was last changed (ms since epoch). */
export type WrappedCopySource<T = unknown> = { content: T; updatedAt: number } | null;

/** Primary key of the scope's row. Must match the table's check constraint. */
export const wrappedCopyRowId = (scope: WrappedCopyScope): string =>
  scope.coupleId ? `couple:${scope.coupleId}` : `user:${scope.userId}`;

/** IndexedDB key for this device's cached copy, per scope, so a shared phone
 *  that switches accounts never shows another couple's text. */
export const wrappedCopyCacheKey = (scope: WrappedCopyScope): string =>
  `template:${wrappedCopyRowId(scope)}`;

/** Row to upsert on save. Shape matches the RLS write policy exactly. */
export const wrappedCopyRow = <T>(scope: WrappedCopyScope, content: T, now: number) => ({
  id: wrappedCopyRowId(scope),
  user_id: scope.userId,
  couple_id: scope.coupleId,
  content,
  updated_at: new Date(now).toISOString(),
});

/**
 * Whether this account may edit its Wrapped text. Linked: only the setter.
 * Solo: always (their own row). Unknown owner or signed out: no — the server
 * refuses anyway, this only decides what the editor shows.
 */
export const canEditWrappedCopy = (
  scope: WrappedCopyScope | null,
  coupleOwnerId: string | null,
): boolean => {
  if (!scope) return false;
  if (!scope.coupleId) return true;
  return coupleOwnerId !== null && coupleOwnerId === scope.userId;
};

/**
 * Which copy to show: the scope's own row, unless this device's cache of that
 * same scope is newer (an unsynced edit); then the old global row as starting
 * text; then null, meaning the built-in defaults. The global row never beats
 * the couple's own text, however recently it changed.
 */
export const pickWrappedCopy = <T>({
  mine,
  cache,
  starter,
}: {
  mine: WrappedCopySource<T>;
  cache: WrappedCopySource<T>;
  starter: WrappedCopySource<T>;
}): T | null => {
  if (mine && cache) return cache.updatedAt > mine.updatedAt ? cache.content : mine.content;
  if (mine) return mine.content;
  if (cache) return cache.content;
  return starter ? starter.content : null;
};
