/**
 * Self-check for the site-access rule. No test framework:
 *   node src/utils/siteAccess.check.ts
 * Node strips the TypeScript types natively.
 */
import assert from "node:assert/strict";
import { hasSiteAccess } from "./siteAccess.ts";

// Password on: only an unlocked session gets in.
assert.equal(hasSiteAccess(true, false), false);
assert.equal(hasSiteAccess(true, true), true);

// The regression: with the site password switched off, every visitor is in —
// whether or not they ever typed a password this session. This is the case the
// nav bar got wrong, showing only Cafés when the whole site was open.
assert.equal(hasSiteAccess(false, false), true);
assert.equal(hasSiteAccess(false, true), true);

console.log("siteAccess.check.ts: all assertions passed");

// --- Site owner (critical issue #2) ---------------------------------------
// Only the account whose auth app_metadata has site_role "owner" may switch
// the site lock and trainer card. app_metadata is set only from the Supabase
// dashboard / service role, never by the user, so it can't be self-granted.
// The RLS policy in sql/2026-12-19-site-lock-owner.sql checks the same claim.
import { SITE_OWNER_ROLE, isSiteOwnerMetadata } from "./siteAccess.ts";

assert.equal(SITE_OWNER_ROLE, "owner");
assert.equal(isSiteOwnerMetadata({ site_role: "owner" }), true);
assert.equal(isSiteOwnerMetadata({ site_role: "owner", provider: "email" }), true);
assert.equal(isSiteOwnerMetadata({ provider: "email" }), false); // ordinary account
assert.equal(isSiteOwnerMetadata({ site_role: "setter" }), false);
assert.equal(isSiteOwnerMetadata({ site_role: "Owner" }), false); // exact match only
assert.equal(isSiteOwnerMetadata({ site_role: ["owner"] }), false); // wrong type
assert.equal(isSiteOwnerMetadata({ site_role: true }), false);
assert.equal(isSiteOwnerMetadata({}), false);
assert.equal(isSiteOwnerMetadata(null), false); // signed out
assert.equal(isSiteOwnerMetadata(undefined), false);
assert.equal(isSiteOwnerMetadata("owner"), false);
// user_metadata is user-editable, so a role there must not count; callers pass
// app_metadata only, and a nested copy inside it doesn't count either.
assert.equal(isSiteOwnerMetadata({ user_metadata: { site_role: "owner" } }), false);

console.log("siteAccess.check.ts: site owner assertions passed");

// --- Admin tabs: whole-site editors only for the site owner (Dec 27) -------
// Stamps, coupons, gifts, shop, Wrapped and settings are each couple's own
// (the shop is being made per couple in its own task). The Trainer tab edits
// trainer_card_config, one row for the whole site, so only the site owner
// sees it, and only the site owner sets per-stamp XP (stored in that row).
import { SITE_OWNER_ONLY_TABS, visibleAdminTabs, canEditSiteWide } from "./siteAccess.ts";

const ALL_TABS = ["stamps", "coupons", "gifts", "shop", "wrapped", "trainer", "settings"];
// "home" is the main page's header: each couple's own words
// (couple_hero_copy), so every couple's setter sees it (his ask, Dec 27).
// "site" (site lock, trainer card switch) used to sit inside Settings behind its
// own owner check; the redesigned admin page gives it a section of its own.
assert.deepEqual([...SITE_OWNER_ONLY_TABS], ["trainer", "site"]);
assert.deepEqual(visibleAdminTabs(["site", "partner"], false), ["partner"]);
assert.deepEqual(visibleAdminTabs(["home", "stamps", "trainer"], false), ["home", "stamps"]);
assert.deepEqual(visibleAdminTabs(ALL_TABS, true), ALL_TABS);
assert.deepEqual(
  visibleAdminTabs(ALL_TABS, false),
  ["stamps", "coupons", "gifts", "shop", "wrapped", "settings"],
);
// A couple's own tabs never disappear for their setter.
for (const own of ["stamps", "coupons", "gifts", "shop", "wrapped", "settings"]) {
  assert.ok(visibleAdminTabs(ALL_TABS, false).includes(own), own);
}
// Order is kept.
assert.deepEqual(visibleAdminTabs(["trainer", "stamps"], true), ["trainer", "stamps"]);

// canEditSiteWide: a brand-new account that just made a partner invite is a
// "pair owner" in the database, but that must not make it a site owner.
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: {} }), false);
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: { provider: "anonymous" } }), false);
assert.equal(canEditSiteWide({ isPairOwner: false, appMetadata: { site_role: "owner" } }), true);
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: { site_role: "owner" } }), true);
assert.equal(canEditSiteWide({ isPairOwner: false, appMetadata: null }), false);

console.log("siteAccess.check.ts: admin tab assertions passed");
