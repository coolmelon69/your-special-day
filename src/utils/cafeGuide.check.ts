/**
 * Test cases for what /cafes shows while there are no lists to show. Written
 * BEFORE the change.
 *
 *   node src/utils/cafeGuide.check.ts
 *
 * Signed out, the page said "Loading the lists…" for seven seconds and then an
 * error; with no signal it never stopped. Now a visitor gets a sample guide and
 * a way in at once, and loading always ends.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mod = await import("./cafeGuide.ts").catch(() => null);

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};

const LOADING = { known: true, signedIn: true, loaded: false, failed: false, tookTooLong: false };
const view = (over: object = {}) => mod!.cafeView({ ...LOADING, ...over });

test("signed out: the sample guide, straight away", () => {
  assert.equal(view({ signedIn: false }), "signed-out");
  assert.equal(view({ signedIn: false, tookTooLong: true }), "signed-out");
});
test("before we know who it is: loading", () => assert.equal(view({ known: false, signedIn: false }), "loading"));
test("signed in and waiting: loading", () => assert.equal(view(), "loading"));
test("the lists are in: ready", () => assert.equal(view({ loaded: true }), "ready"));
test("the read failed: say so", () => assert.equal(view({ failed: true }), "failed"));
test("loading never goes on forever", () => {
  assert.equal(view({ tookTooLong: true }), "failed");
  assert.equal(view({ known: false, signedIn: false, tookTooLong: true }), "failed");
  assert.ok(mod!.CAFE_PATIENCE_MS <= 8000 && mod!.CAFE_PATIENCE_MS >= 3000);
});
test("lists that arrive late still show", () => assert.equal(view({ loaded: true, tookTooLong: true }), "ready"));
test("a failed refresh doesn't hide lists already on screen", () => assert.equal(view({ loaded: true, failed: true }), "ready"));

test("the sample has a few lists, each with a winner, and no personal names", () => {
  const lists = mod!.SAMPLE_LISTS;
  assert.ok(lists.length >= 3);
  for (const list of lists) {
    assert.ok(list.icon && list.name && list.winner);
    assert.ok(list.score >= 1 && list.score <= 5);
  }
  assert.doesNotMatch(JSON.stringify(lists), /mochi|melon/i);
});

test("all three café pages use it, and none is left with an endless loader", () => {
  for (const page of ["CafesPage", "CafeCategoryPage", "CafeAchievementsPage"]) {
    const source = readFileSync(`src/pages/${page}.tsx`, "utf8");
    assert.match(source, /signed-out/, page);
    assert.doesNotMatch(source, /(categories|places)\.isPending|categoryPending/, page);
  }
});
test("nothing is asked of the database until someone is signed in", () => {
  const hook = readFileSync("src/hooks/useCafes.ts", "utf8");
  assert.equal([...hook.matchAll(/enabled: !!owner/g)].length, 2);
});
test("/cafes stays open while the site lock is on", () => {
  assert.match(readFileSync("src/SiteGate.tsx", "utf8"), /location\.pathname === "\/cafes"/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
