/**
 * Self-check for coupon redemption. No test framework:
 *   node src/utils/couponRedemption.check.ts
 *
 * The database does the redeeming (sql/server-stamps/), so a price, a missing
 * stamp or an earlier redemption can't be skipped from the browser. These
 * cases are the browser's half: ask once, pass the answer on, and never leave
 * the button waiting. A tester's button stayed on "Marking it spent…" after
 * the coupon had gone through: the screen first read the list again, in three
 * more requests with no time limit.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  redeemCouponWith,
  resolveScannedCoupon,
  couponKey,
  convertCouponId,
  serverCouponNumber,
  type ServerRedeem,
} from "./couponRedemption.ts";
import type { AchievementData } from "./achievementData.ts";

const empty = (): AchievementData => ({
  redeemedCouponIds: [],
  achievementsUnlocked: [],
  achievementTimestamps: {},
});

const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => cases.push([name, fn]);

const serverSays = (answer: ServerRedeem) => {
  const calls: string[] = [];
  return {
    calls,
    server: async (key: string) => {
      calls.push(key);
      return answer;
    },
  };
};

const priced = { id: "custom-abc", priceCoins: 40 };
const free = { id: 2 as number | string };
const read = (path: string): string => readFileSync(path, "utf8");

test("the server is asked once, by the coupon's own id, and its list is the answer", async () => {
  const data = { ...empty(), redeemedCouponIds: [1, convertCouponId("custom-abc")] };
  const srv = serverSays({ status: "redeemed", data });
  assert.deepEqual(await redeemCouponWith(srv.server, priced), { status: "redeemed", data });
  assert.deepEqual(srv.calls, ["custom:custom-abc"]);
  const two = serverSays({ status: "already", data });
  assert.deepEqual(await redeemCouponWith(two.server, free), { status: "already", data });
  assert.deepEqual(two.calls, ["default:2"]);
});

test("a no from the server is passed on", async () => {
  for (const status of ["not_enough_coins", "not_enough_stamps", "unknown_coupon", "error"] as const) {
    assert.deepEqual(await redeemCouponWith(serverSays({ status }).server, priced), { status });
  }
});

test("before the database update nothing is given away", async () => {
  assert.equal((await redeemCouponWith(serverSays({ status: "missing" }).server, priced)).status, "needs_update");
  assert.equal((await redeemCouponWith(serverSays({ status: "missing" }).server, free)).status, "needs_update");
});

test("a server that throws is an error", async () => {
  const server = async (): Promise<ServerRedeem> => { throw new Error("network down"); };
  assert.equal((await redeemCouponWith(server, free)).status, "error");
});

test("no answer at all frees the button after the limit", async () => {
  const outcome = await Promise.race([
    redeemCouponWith(() => new Promise<ServerRedeem>(() => {}), free, 20),
    new Promise((resolve) => setTimeout(() => resolve("still waiting"), 500)),
  ]);
  assert.deepEqual(outcome, { status: "no_answer" });
});

test("an answer just in time still counts", async () => {
  const slow = () => new Promise<ServerRedeem>((r) => setTimeout(() => r({ status: "redeemed", data: empty() }), 20));
  assert.equal((await redeemCouponWith(slow, free, 400)).status, "redeemed");
});

test("the button doesn't wait for anything after the server's answer", async () => {
  const source = read("src/utils/redeemCoupon.ts");
  const redeem = source.slice(source.indexOf("export const redeemCoupon ="), source.indexOf("export const resetCoupon"));
  assert.ok(redeem.length > 0);
  assert.doesNotMatch(redeem, /loadCoupon|refreshed/);
});

test("every way a redeem can stop has its own words", async () => {
  const source = read("src/utils/redeemCoupon.ts");
  for (const status of ["not_enough_coins", "not_enough_stamps", "unknown_coupon", "needs_update", "no_answer"]) {
    assert.match(source, new RegExp(`case "${status}":\\s*\\n\\s*return "`), status);
  }
});

test("the coin count is read again after a paid coupon", async () => {
  assert.match(read("src/components/GiftCouponsSection.tsx"), /if \(source\?\.priceCoins\) void refreshProfile\(\)/);
});

test("coupon keys name default and custom coupons apart", async () => {
  assert.equal(couponKey(3), "default:3");
  assert.equal(couponKey("custom-1734567890123"), "custom:custom-1734567890123");
});

test("the database's coupon number matches the app's for every kind of id", async () => {
  const ids = [
    "custom-1734567890123",
    "a",
    "",
    "9f1c2d3e-4b5a-6789-abcd-ef0123456789",
    "x".repeat(500),
    "Zoo Day",
  ];
  for (let i = 0; i < 300; i++) ids.push(`custom-${Math.floor(Math.random() * 1e13)}-${i}`);
  for (const id of ids) {
    assert.equal(serverCouponNumber(`custom:${id}`), convertCouponId(id), `id ${id}`);
  }
  assert.equal(serverCouponNumber("default:2"), 2);
});

// ---- #11: a QR scan redeems only a real coupon from the book ----

const book = [
  { id: 1, requiredStamps: 1 },
  { id: 2, requiredStamps: 2 },
  { id: "custom-abc", requiredStamps: 1, priceCoins: 40 },
];

test("a scanned number that isn't in the book is refused", async () => {
  assert.equal(resolveScannedCoupon(99, book, 10).status, "unknown");
  assert.equal(resolveScannedCoupon(12345, book, 10).status, "unknown");
});

test("a scanned coupon still locked by stamps is refused", async () => {
  assert.equal(resolveScannedCoupon(2, book, 1).status, "locked");
});

test("a scanned custom coupon resolves to that coupon, with the book's price", async () => {
  const r = resolveScannedCoupon(convertCouponId("custom-abc"), book, 1);
  assert.equal(r.status, "ok");
  if (r.status === "ok") {
    assert.equal(r.coupon.id, "custom-abc");
    assert.equal(r.coupon.priceCoins, 40);
  }
});

test("a scanned default coupon resolves when unlocked", async () => {
  const r = resolveScannedCoupon(1, book, 1);
  assert.equal(r.status, "ok");
});

test("a scan with a non-number id is refused", async () => {
  assert.equal(resolveScannedCoupon("1" as unknown as number, book, 10).status, "unknown");
  assert.equal(resolveScannedCoupon(Number.NaN, book, 10).status, "unknown");
});

let failures = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failures++;
    console.error(`FAIL ${name}\n     ${(e as Error).message}`);
  }
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
if (failures) process.exit(1);
