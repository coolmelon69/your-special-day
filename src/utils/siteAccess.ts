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

/**
 * The auth app_metadata role that marks the site owner, the only account
 * allowed to switch the site lock and trainer card (critical issue #2).
 * app_metadata can be set only from the Supabase dashboard or service role,
 * so nobody can grant it to themselves. RLS on global_admin_settings checks
 * the same claim (sql/2026-12-19-site-lock-owner.sql).
 */
export const SITE_OWNER_ROLE = "owner";

/** Whether an account's app_metadata (never user_metadata) marks it as the site owner. */
export const isSiteOwnerMetadata = (appMetadata: unknown): boolean =>
  typeof appMetadata === "object" &&
  appMetadata !== null &&
  (appMetadata as Record<string, unknown>).site_role === SITE_OWNER_ROLE;

/**
 * Admin sections that edit one row for the whole site ("site" is the site
 * lock and the trainer card switch). Every other tab edits the
 * signed-in couple's own data, so their setter keeps it.
 */
export const SITE_OWNER_ONLY_TABS: readonly string[] = ["trainer", "site"];

/** The admin tabs to show, in their order. */
export const visibleAdminTabs = <T extends string>(tabs: readonly T[], siteOwner: boolean): T[] =>
  tabs.filter((tab) => siteOwner || !SITE_OWNER_ONLY_TABS.includes(tab));

/**
 * Whether this account may change whole-site settings. Being a couple's owner
 * (is_pair_owner) never counts: any new account becomes one by making a
 * partner invite. Only the app_metadata role does.
 */
export const canEditSiteWide = ({ appMetadata }: { isPairOwner: boolean; appMetadata: unknown }): boolean =>
  isSiteOwnerMetadata(appMetadata);
