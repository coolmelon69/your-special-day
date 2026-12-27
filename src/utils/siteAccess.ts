/**
 * Whether the private pages are reachable — the one question the route gate
 * and the navigation bar have to answer the same way.
 *
 * Two independent switches open the site: the admin turning the site password
 * off (`siteLockEnabled === false`), or this session having unlocked it. The
 * nav used to read `isSiteUnlocked()` alone, so with the password switched off
 * the pages opened but the bar still collapsed to the single Cafés link.
 *
 * Deliberately free of imports so `siteAccess.check.ts` runs under plain node.
 */
export const hasSiteAccess = (
  siteLockEnabled: boolean,
  unlocked: boolean
): boolean => !siteLockEnabled || unlocked;

/** What the site gate shows: a neutral splash, the password screen, or the site. */
export type SiteGateView = "loading" | "lockscreen" | "site";

/**
 * The gate's one decision. `siteLockEnabled` is the admin toggle as loaded
 * from Supabase, or `null` while that load is still in flight.
 * `passwordLocked` is true on a private page this session hasn't unlocked.
 */
export const siteGateView = (
  siteLockEnabled: boolean | null,
  passwordLocked: boolean
): SiteGateView => {
  // Unlocked session or public page: nothing to wait for.
  if (!passwordLocked) return "site";
  // Toggle still loading: show neither the password screen (it would flash
  // and vanish when the lock is off) nor the site (the lock might be on).
  if (siteLockEnabled === null) return "loading";
  return siteLockEnabled ? "lockscreen" : "site";
};

/**
 * Pages anyone can open whatever the site lock says, signed in or not: the
 * privacy policy, and deleting your own account. Exact matches only, so
 * nothing private sits under them by accident.
 */
const ALWAYS_OPEN_PATHS = ["/privacy", "/delete-account"];

export const isAlwaysOpenPath = (pathname: string): boolean =>
  ALWAYS_OPEN_PATHS.includes(pathname.replace(/\/$/, ""));
