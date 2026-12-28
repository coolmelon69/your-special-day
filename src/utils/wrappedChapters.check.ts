/**
 * Tests for what the home page promises about Wrapped, and for the coupon
 * number inside it. Written before the change.
 *
 *   node src/utils/wrappedChapters.check.ts
 *
 * Home said eleven chapters whatever there was, and Wrapped always said no
 * coupons were used, because the page never told it how many.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeWrappedStats } from "./wrappedStats.ts";

const chapters = await import("./wrappedChapters.ts").catch(() => null);
const read = (path: string): string => readFileSync(path, "utf8");
const page = read("src/pages/WrappedPage.tsx");
const card = read("src/components/WrappedTeaserCard.tsx");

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

test("nine chapters with photos, eight without", () => {
  assert.equal(chapters!.chapterCount(true, 0), 9);
  assert.equal(chapters!.chapterCount(false, 0), 8);
});
test("the couple's own slides are added, as on the tester's account", () => {
  assert.equal(chapters!.chapterCount(true, 1), 10);
  assert.equal(chapters!.chapterCount(false, 3), 11);
});
test("the count is of the slides the page really plays", () => {
  const ids = [...page.matchAll(/\bid: "([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [...chapters!.BUILT_IN_CHAPTERS]);
});
test("the home page counts instead of promising a number", () => {
  assert.doesNotMatch(card, /eleven|11 chapters/i);
  assert.match(card, /chapterCount\(/);
});

const stamp = { time: "9:00 AM", title: "Cafe", checkedAt: "2026-12-01T01:00:00Z" };
test("Wrapped is told how many coupons were used", () => {
  assert.match(page, /useWrappedStats\(useSpentCouponCount\(\)\)/);
  assert.equal(computeWrappedStats([stamp], [], 5).couponsRedeemed, 5);
});
test("a count that couldn't be read is not shown as none", () => {
  assert.equal(computeWrappedStats([stamp], [], null as never).couponsRedeemed, null);
  assert.match(read("src/components/wrapped/slides.tsx"), /stats\.couponsRedeemed \?\? "–"/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
