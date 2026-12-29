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

const ids = () => adminGroups().flatMap((g) => g.sections.map((s) => s.id));

// --- Everything the old tabs held has a section ----------------------------
assert.deepEqual(ids(), [
  "plans", "coupons", "gifts", "shop", // the day
  "cards", "wrapped", // keepsakes
  "home", "partner", "trainer", // the two of you (their main page's words; link, teams, coins, start over; ranks and the trainer card)
]);
assert.equal(new Set(ADMIN_SECTIONS.map((s) => s.id)).size, ADMIN_SECTIONS.length, "ids are unique");
for (const s of ADMIN_SECTIONS) {
  assert.ok(s.label.length <= 18, `${s.label}: too long for the phone bar`);
  assert.ok(/^[a-z-]+$/.test(s.id), `${s.id} must work as a #link`);
}

// --- The panel is the couple's (his rule, Dec 28) ---------------------------
// Every section belongs to whoever set up the couple, so there is no list of
// sections to hide from them. The site lock moved to /site-lock.
assert.equal(ADMIN_SECTIONS.find((s) => s.id === "wrapped")?.hint, "Slide words, extra slides and soundtrack");
assert.ok(ADMIN_SECTIONS.some((s) => s.id === "trainer"), "ranks are the couple's");
assert.ok(!ADMIN_SECTIONS.some((s) => /site/i.test(s.id + s.label)), "the site lock isn't a couple's setting");
assert.ok(!adminGroups().some((g) => /site/i.test(g.label)));
// No empty heading is left behind.
assert.ok(adminGroups().every((g) => g.sections.length > 0));

// --- Links -----------------------------------------------------------------
assert.equal(sectionFromHash(""), "contents");
assert.equal(sectionFromHash("#coupons"), "coupons");
assert.equal(sectionFromHash("#trainer"), "trainer");
assert.equal(sectionFromHash("#nonsense"), "contents");
assert.equal(sectionFromHash("#site"), "contents"); // an old bookmark

// --- The one live line under each section ----------------------------------
assert.equal(countLine(7, 1, "stop"), "7 stops, 1 hidden");
assert.equal(countLine(1, 0, "coupon"), "1 coupon");
assert.equal(countLine(0, 0, "gift"), "0 gifts");
assert.equal(countLine(2, 2, "stop"), "2 stops, 2 hidden");

console.log("adminSections.check: all assertions passed");
