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
// the site lock. app_metadata is set only from the Supabase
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

// --- The site lock's own page (Dec 28) --------------------------------------
// Whoever set up a couple runs everything in the admin panel; the site lock is
// the one thing left for site owners, on a page that opens even while the
// site is locked. It shows nothing but a sign-in to anyone else.
import { canEditSiteWide, isAlwaysOpenPath } from "./siteAccess.ts";
assert.equal(isAlwaysOpenPath("/site-lock"), true);
assert.equal(isAlwaysOpenPath("/site-lock/"), true);
for (const p of ["/site-lock/x", "/site-lockx", "/admin", "/admin/login"]) assert.equal(isAlwaysOpenPath(p), false, p);

import { isLandingRequest, isLaunchHostname, isSiteLockExempt, LAUNCH_HOSTNAME } from "./siteAccess.ts";
assert.equal(LAUNCH_HOSTNAME, "launch-special-day.vercel.app");
assert.equal(isLaunchHostname("launch-special-day.vercel.app"), true);
assert.equal(isLaunchHostname("www.adamdanial.xyz"), false);
assert.equal(isLaunchHostname("special-day-alpha.vercel.app"), false);
assert.equal(isLaunchHostname("localhost"), false);
assert.equal(isAlwaysOpenPath("/launch"), true);
assert.equal(isAlwaysOpenPath("/launch/"), true);
assert.equal(isAlwaysOpenPath("/"), false);
assert.equal(isAlwaysOpenPath("/", "www.adamdanial.xyz"), false);
assert.equal(isAlwaysOpenPath("/", "special-day-alpha.vercel.app"), false);
assert.equal(isAlwaysOpenPath("/", "localhost"), false);
assert.equal(isAlwaysOpenPath("/", "launch-special-day.vercel.app"), true);
assert.equal(isLandingRequest("/launch", "localhost"), true);
assert.equal(isLandingRequest("/", "localhost"), false);
assert.equal(isLandingRequest("/", "launch-special-day.vercel.app"), true);
assert.equal(isLandingRequest("/stamps", "launch-special-day.vercel.app"), false);
assert.equal(isSiteLockExempt("/launch", "localhost"), true);
assert.equal(isSiteLockExempt("/", "launch-special-day.vercel.app"), true);
assert.equal(isSiteLockExempt("/stamps", "launch-special-day.vercel.app"), true);
assert.equal(isSiteLockExempt("/", "www.adamdanial.xyz"), false);
assert.equal(isSiteLockExempt("/stamps", "localhost"), false);
for (const p of ["/launch/x", "/launchpad", "/Launch"]) assert.equal(isAlwaysOpenPath(p), false, p);

console.log("siteAccess.check.ts: launch landing assertions passed");

// canEditSiteWide: a brand-new account that just made a partner invite is a
// "pair owner" in the database, but that must not make it a site owner.
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: {} }), false);
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: { provider: "anonymous" } }), false);
assert.equal(canEditSiteWide({ isPairOwner: false, appMetadata: { site_role: "owner" } }), true);
assert.equal(canEditSiteWide({ isPairOwner: true, appMetadata: { site_role: "owner" } }), true);
assert.equal(canEditSiteWide({ isPairOwner: false, appMetadata: null }), false);

console.log("siteAccess.check.ts: site lock page assertions passed");
