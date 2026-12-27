/**
 * Test cases for the redesigned admin page's sections. Written BEFORE the code.
 *
 *   node src/utils/adminSections.check.ts
 *
 * Goal: every admin part is one tap away from a grouped contents list, nobody
 * sees a part they can't use, and a link to a section opens that section.
 */
import assert from "node:assert/strict";
import { ADMIN_SECTIONS, adminGroups, countLine, sectionFromHash } from "./adminSections.ts";
import { SITE_OWNER_ONLY_TABS } from "./siteAccess.ts";

const ids = (siteOwner: boolean) => adminGroups(siteOwner).flatMap((g) => g.sections.map((s) => s.id));

// --- Everything the old tabs held has a section ----------------------------
assert.deepEqual(ids(true), [
  "plans", "coupons", "gifts", "shop", // the day
  "cards", "wrapped", // keepsakes
  "home", "partner", // the two of you (their main page's words; link, teams, coins, start over)
  "trainer", "site", // whole site
]);
assert.equal(new Set(ADMIN_SECTIONS.map((s) => s.id)).size, ADMIN_SECTIONS.length, "ids are unique");
for (const s of ADMIN_SECTIONS) {
  assert.ok(s.label.length <= 18, `${s.label}: too long for the phone bar`);
  assert.ok(/^[a-z-]+$/.test(s.id), `${s.id} must work as a #link`);
}

// --- Whole-site parts only for the site owner ------------------------------
assert.deepEqual(ids(false), ["plans", "coupons", "gifts", "shop", "cards", "wrapped", "home", "partner"]);
// The same list siteAccess gates on, so the two can't drift apart.
assert.deepEqual(
  ADMIN_SECTIONS.filter((s) => s.group === "site").map((s) => s.id).sort(),
  [...SITE_OWNER_ONLY_TABS].sort(),
);
// No empty heading is left behind for anyone.
assert.ok(adminGroups(false).every((g) => g.sections.length > 0));
assert.ok(!adminGroups(false).some((g) => g.id === "site"));

// --- Links -----------------------------------------------------------------
assert.equal(sectionFromHash("", true), "contents");
assert.equal(sectionFromHash("#coupons", false), "coupons");
assert.equal(sectionFromHash("#nonsense", true), "contents");
// Typing the link doesn't get anyone past the owner check.
for (const id of SITE_OWNER_ONLY_TABS) {
  assert.equal(sectionFromHash(`#${id}`, false), "contents", id);
  assert.equal(sectionFromHash(`#${id}`, true), id);
}

// --- The one live line under each section ----------------------------------
assert.equal(countLine(7, 1, "stop"), "7 stops, 1 hidden");
assert.equal(countLine(1, 0, "coupon"), "1 coupon");
assert.equal(countLine(0, 0, "gift"), "0 gifts");
assert.equal(countLine(2, 2, "stop"), "2 stops, 2 hidden");

console.log("adminSections.check: all assertions passed");
