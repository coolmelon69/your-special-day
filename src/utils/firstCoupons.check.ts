/**
 * Test cases for the coupons and the menu while a page loads. Written BEFORE the fix.
 *
 *   node src/utils/firstCoupons.check.ts
 *
 * After a reload the coupon page showed the built-in coupons as still to spend
 * for a few seconds, also ones the couple hides or had spent, and the menu said
 * "Log in" to someone who was signed in.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const page = read("src/components/GiftCouponsSection.tsx");
const nav = read("src/components/NavigationBar.tsx");
const context = read("src/contexts/AdventureContext.tsx");
const scan = read("src/pages/ScanQRPage.tsx");
const sync = read("src/utils/supabaseSync.ts");

const cases: Array<[string, () => void]> = [
  ["made-up coupons never stand in for a signed-in person's own", () => {
    assert.match(page, /const coupons: Coupon\[\] = contextCoupons\.map/);
    assert.match(context, /opening\.account \? \[\] : SAMPLE_COUPONS/);
    assert.match(context, /if \(!user\) \{[^}]*setCoupons\(SAMPLE_COUPONS\);\s*return;/);
    assert.equal(context.match(/setCoupons\(SAMPLE_COUPONS\)/g)?.length, 1);
  }],
  ["the book waits for its coupons and for what's spent", () => {
    assert.match(page, /couponsIn && spentFor === user\.id \? "ready"/);
    assert.match(page, /if \(bookStatus !== "ready"\) \{\s*return <NotReady/);
  }],
  ["\"couldn't read what's spent\" is never taken for \"nothing spent\"", () => {
    assert.match(page, /readCouponAchievements\(\)/);
    assert.doesNotMatch(page, /loadCouponAchievements/);
    const reader = sync.slice(sync.indexOf("export const readCouponAchievements"), sync.indexOf("export const loadSpentCouponIds"));
    assert.match(reader, /if \(error\) throw error/);
  }],
  ["a book read only in part isn't called ready", () => {
    assert.match(context, /if \(!wholeBook\) \{\s*setCouponsFailedFor\(user\.id\)/);
    assert.match(context, /couponsFor === user\.id \? "ready"/);
  }],
  ["scanning before the coupons are in doesn't call a coupon unknown", () =>
    assert.match(scan, /"unknown" && !couponsReadyRef\.current/)],
  ["the menu shows whoever the rest of the site has signed in", () => {
    assert.match(nav, /const \{ user, [^}]*\} = useAdventure\(\)/);
    assert.doesNotMatch(nav, /setUser|getCurrentUser/);
  }],
  ["a log-out that didn't happen isn't shown as one", () =>
    assert.match(nav, /const \{ error \} = await signOut\(\);\s*if \(error\) toast\.error/)],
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
