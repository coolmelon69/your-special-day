/**
 * Test cases for the first built-in coupon. Written BEFORE the change.
 *
 *   node src/utils/starterCoupons.check.ts
 *
 * New accounts used to start with "Free Zoo Negara Entry". They get a neutral
 * one now. Books that already had the zoo coupon keep it, and a couple's book
 * is its owner's, so both partners always read the same words.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COUPON_SWAP_AT, keepsZooCoupon, starterCoupons } from "./starterCoupons.ts";
import { SAMPLE_COUPONS } from "./sampleDay.ts";

const ME = "me";
const THEM = "them";
const before = new Date(COUPON_SWAP_AT - 1).toISOString();
const after = new Date(COUPON_SWAP_AT).toISOString();
const couple = (ownerId: string, partnerId: string | null, createdAt: string | null) => ({ ownerId, partnerId, createdAt });
const keeps = (accountCreatedAt: string | null | undefined, pair: ReturnType<typeof couple> | null = null, oldestCouponAt: number | null = null) =>
  keepsZooCoupon({ userId: ME, accountCreatedAt, couple: pair, oldestCouponAt });

const cases: Array<[string, () => void]> = [
  ["an account from before the swap keeps the zoo coupon", () => assert.equal(keeps(before), true)],
  ["an account made from then on doesn't get it", () => assert.equal(keeps(after), false)],
  ["not knowing how old an account is changes nothing for it", () => {
    for (const unknown of [null, undefined, "", "not a date"]) assert.equal(keeps(unknown), true, String(unknown));
  }],
  ["an owner's own account decides, linked or waiting", () => {
    assert.equal(keeps(before, couple(ME, THEM, after)), true);
    assert.equal(keeps(before, couple(ME, null, after)), true);
    assert.equal(keeps(after, couple(ME, THEM, after)), false);
  }],
  ["a partner reads the owner's book, whatever their own age", () => {
    assert.equal(keeps(after, couple(THEM, ME, before)), true);
    assert.equal(keeps(before, couple(THEM, ME, after)), false);
    assert.equal(keeps(after, couple(THEM, ME, after)), false);
  }],
  ["a coupon written before the swap shows the owner's book is an old one", () => {
    assert.equal(keeps(after, couple(THEM, ME, after), COUPON_SWAP_AT - 1), true);
    assert.equal(keeps(after, couple(THEM, ME, after), COUPON_SWAP_AT + 1), false);
  }],
  ["the same three places, stamps and numbers: what's spent stays spent", () => {
    for (const zoo of [true, false]) assert.deepEqual(starterCoupons(zoo).map((c) => [c.id, c.requiredStamps]), [[1, 1], [2, 2], [3, 3]]);
  }],
  ["the zoo coupon is word for word the old one", () =>
    assert.deepEqual(starterCoupons(true)[0], { id: 1, title: "Free Zoo Negara Entry", description: "A fun day exploring the zoo together!", emoji: "🦁", color: "from-pink-400 to-rose-500", requiredStamps: 1, category: "adventure" })],
  ["the new first coupon is the neutral one visitors see", () => {
    assert.equal(starterCoupons(false)[0].title, "Breakfast in bed");
    assert.equal(starterCoupons(false)[0].description, SAMPLE_COUPONS[0].description);
    assert.doesNotMatch(JSON.stringify(starterCoupons(false)), /zoo|negara/i);
  }],
  ["the other two are the same for everyone", () => {
    assert.deepEqual(starterCoupons(false).slice(1), starterCoupons(true).slice(1));
    assert.deepEqual(starterCoupons(false).slice(1).map((c) => c.title), ["Dinner Choice", "Movie Pick"]);
  }],
  ["one list only: the book and the editor can't drift apart", () => {
    for (const file of ["src/contexts/AdventureContext.tsx", "src/components/admin/CouponsManager.tsx"]) {
      const code = readFileSync(file, "utf8");
      assert.doesNotMatch(code, /Zoo Negara|title: "(Dinner Choice|Movie Pick)"/, file);
      assert.match(code, /starterCoupons\(/, file);
    }
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    run();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${(e as Error).message.split("\n")[0]}`);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
