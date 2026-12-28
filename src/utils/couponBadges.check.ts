/**
 * Tests for the Coupon Master seal. Written before the change.
 *
 *   node src/utils/couponBadges.check.ts
 *
 * It says "Redeemed all available coupons!". It was given when the coupons were
 * counted wrongly, and it stayed on when the book got new ones, so it showed as
 * earned beside coupons nobody had used. What's saved isn't touched: the seal is
 * worked out from the book on the page.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const badges = await import("./couponBadges.ts").catch(() => null);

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
const has = (stored: string[], book: number[], spent: number[]) => badges!.shownBadges(stored, book, spent).includes("coupon-master");

test("saved early, with coupons still unspent: not shown", () => {
  assert.equal(has(["adventure-seeker", "coupon-master"], [1, 2, 3, 10500], [1, 10500]), false);
});
test("every coupon in the book spent: shown", () => {
  assert.equal(has(["adventure-seeker", "coupon-master"], [1, 2], [2, 1]), true);
});
test("a new coupon in the book takes it off until that one is used", () => {
  assert.equal(has(["coupon-master"], [1, 2, 3], [1, 2]), false);
  assert.equal(has(["coupon-master"], [1, 2, 3], [1, 2, 3]), true);
});
test("spent coupons that have left the book don't stand in for ones in it", () => {
  assert.equal(has(["coupon-master"], [1, 2], [1, 777, 888]), false);
});
test("the last unspent coupon was removed: everything in the book is spent, so it shows", () => {
  assert.equal(has(["adventure-seeker"], [1, 2], [1, 2]), true);
});
test("an empty book earns nothing", () => {
  assert.equal(has(["coupon-master"], [], []), false);
});
test("the other two seals are left alone", () => {
  assert.deepEqual(badges!.shownBadges(["adventure-seeker", "romantic-explorer", "coupon-master"], [1, 2], [1]), ["adventure-seeker", "romantic-explorer"]);
});
test("the coupon page shows these, not the saved list, and saves nothing", () => {
  const page = readFileSync("src/components/GiftCouponsSection.tsx", "utf8");
  assert.match(page, /shownBadges\(/);
  assert.doesNotMatch(page, /isUnlocked=\{achievementData\.achievementsUnlocked/);
  assert.doesNotMatch(page, /syncCouponAchievements/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
