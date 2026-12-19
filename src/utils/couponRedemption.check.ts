/**
 * Self-check for coupon redemption. No test framework:
 *   node src/utils/couponRedemption.check.ts
 *
 * The bug this guards against: `coupon_achievements` holds every redemption in
 * one array. The old redeem treated a failed read the same as "no row yet",
 * started from an empty list and wrote it back, so one flaky load followed by
 * a redeem erased every earlier redemption. These cases drive the real
 * `redeemWith` against an in-memory store that can fail or change underneath.
 */
import assert from "node:assert/strict";
import {
  redeemWith,
  redeemCouponWith,
  resolveScannedCoupon,
  couponKey,
  convertCouponId,
  serverCouponNumber,
  type CouponRow,
  type RedemptionStore,
  type ServerRedeem,
  type WriteOutcome,
} from "./couponRedemption.ts";
import type { AchievementData } from "./achievementData.ts";

const empty = (): AchievementData => ({
  redeemedCouponIds: [],
  achievementsUnlocked: [],
  achievementTimestamps: {},
});

/** An in-memory `coupon_achievements` row with a version stamp, plus knobs to
 *  make loads fail or to let another device write between a load and a save. */
const makeStore = (initial: AchievementData | null) => {
  let row: CouponRow | null = initial ? { data: initial, version: "v0" } : null;
  let versionCounter = 0;
  const writes: AchievementData[] = [];
  const state = {
    failLoads: 0,
    failAllLoads: false,
    failWrites: false,
    /** Runs once, right after the next load returns: another device's write. */
    beforeNextWrite: null as null | (() => void),
  };

  const store: RedemptionStore = {
    async load() {
      if (state.failAllLoads || state.failLoads > 0) {
        if (state.failLoads > 0) state.failLoads--;
        return { ok: false };
      }
      return { ok: true, data: row ? structuredClone(row) : null };
    },
    async save(next, expectedVersion): Promise<WriteOutcome> {
      if (state.beforeNextWrite) {
        const f = state.beforeNextWrite;
        state.beforeNextWrite = null;
        f();
      }
      if (state.failWrites) return "error";
      const currentVersion = row ? row.version : null;
      if (currentVersion !== expectedVersion) return "conflict";
      row = { data: structuredClone(next), version: `v${++versionCounter}` };
      writes.push(structuredClone(next));
      return "ok";
    },
  };

  /** Another device redeems directly against the row. */
  const otherDeviceRedeems = (id: number) => {
    const base = row ? row.data : empty();
    row = {
      data: { ...base, redeemedCouponIds: [...base.redeemedCouponIds, id] },
      version: `v${++versionCounter}`,
    };
  };

  return { store, state, writes, otherDeviceRedeems, get row() { return row; } };
};

const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => cases.push([name, fn]);

// ---- the critical bug ----

test("a failed load blocks the redeem and writes nothing", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1, 2] });
  s.state.failAllLoads = true;
  const result = await redeemWith(s.store, 3, 5);
  assert.equal(result.status, "load_failed");
  assert.equal(s.writes.length, 0, "nothing may be written after a failed load");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2], "earlier redemptions survive");
});

test("a failed load ignores the screen's stale copy instead of saving it", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1, 2] });
  s.state.failAllLoads = true;
  // The page's own load also failed, so what it hands over is empty.
  const result = await redeemWith(s.store, 3, 5, empty());
  assert.equal(result.status, "load_failed");
  assert.equal(s.writes.length, 0);
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2]);
});

// ---- ordinary redeems ----

test("a redeem adds the coupon to the existing list", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1, 2] });
  const result = await redeemWith(s.store, 3, 5);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2, 3]);
});

test("the first redeem creates the row", async () => {
  const s = makeStore(null);
  const result = await redeemWith(s.store, 1, 3);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1]);
  assert.ok(s.row?.data.achievementsUnlocked.includes("adventure-seeker"));
});

test("with no row yet, the screen's copy is kept as the starting list", async () => {
  const s = makeStore(null);
  const result = await redeemWith(s.store, 2, 5, { ...empty(), redeemedCouponIds: [1] });
  assert.equal(result.status, "redeemed");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2]);
});

test("redeeming a coupon twice reports already and writes nothing", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1, 2] });
  const result = await redeemWith(s.store, 2, 5);
  assert.equal(result.status, "already");
  assert.equal(s.writes.length, 0);
});

test("coupon-master unlocks when every coupon is redeemed", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1, 2] });
  await redeemWith(s.store, 3, 3);
  assert.ok(s.row?.data.achievementsUnlocked.includes("coupon-master"));
});

test("a failed write reports an error", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  s.state.failWrites = true;
  const result = await redeemWith(s.store, 2, 5);
  assert.equal(result.status, "error");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1]);
});

// ---- two devices at once: only the new coupon is added ----

test("another device's redeem between load and save is kept", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  s.state.beforeNextWrite = () => s.otherDeviceRedeems(7);
  const result = await redeemWith(s.store, 2, 10);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(
    [...(s.row?.data.redeemedCouponIds ?? [])].sort((a, b) => a - b),
    [1, 2, 7],
    "both devices' coupons survive",
  );
});

test("another device creating the row first is kept", async () => {
  const s = makeStore(null);
  s.state.beforeNextWrite = () => s.otherDeviceRedeems(7);
  const result = await redeemWith(s.store, 2, 10);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(
    [...(s.row?.data.redeemedCouponIds ?? [])].sort((a, b) => a - b),
    [2, 7],
  );
});

test("if the other device redeemed the same coupon, the answer is already", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  s.state.beforeNextWrite = () => s.otherDeviceRedeems(2);
  const result = await redeemWith(s.store, 2, 10);
  assert.equal(result.status, "already");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2]);
});

test("a load that fails on the retry still blocks the write", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  s.state.beforeNextWrite = () => {
    s.otherDeviceRedeems(7);
    s.state.failAllLoads = true;
  };
  const result = await redeemWith(s.store, 2, 10);
  assert.equal(result.status, "load_failed");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 7]);
});

test("endless conflicts give up with an error instead of looping", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const always: RedemptionStore = {
    load: s.store.load,
    save: async () => "conflict",
  };
  const result = await redeemWith(always, 2, 10);
  assert.equal(result.status, "error");
});

test("a load that throws counts as a failed load", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const throwing: RedemptionStore = {
    load: async () => {
      throw new Error("network down");
    },
    save: s.store.save,
  };
  const result = await redeemWith(throwing, 2, 10);
  assert.equal(result.status, "load_failed");
  assert.equal(s.writes.length, 0);
});

// ---- #11: paid coupons charge coins, on the server ----

const serverSays = (answer: ServerRedeem) => {
  const calls: Array<{ key: string; total: number }> = [];
  return {
    calls,
    server: async (key: string, total: number) => {
      calls.push({ key, total });
      return answer;
    },
  };
};

const priced = { id: "custom-abc", priceCoins: 40 };
const free = { id: 2 as number | string };

test("a priced coupon is redeemed through the server, which takes the coins", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({
    status: "redeemed",
    data: { ...empty(), redeemedCouponIds: [1, convertCouponId("custom-abc")] },
  });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, priced, 5);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(srv.calls, [{ key: "custom:custom-abc", total: 5 }]);
  assert.equal(s.writes.length, 0, "the browser never writes a paid redeem itself");
});

test("not enough coins: nothing is redeemed", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({ status: "not_enough_coins" });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, priced, 5);
  assert.equal(result.status, "not_enough_coins");
  assert.equal(s.writes.length, 0);
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1]);
});

test("a priced coupon is refused, not given free, before the database update", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({ status: "missing" });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, priced, 5);
  assert.equal(result.status, "needs_update");
  assert.equal(s.writes.length, 0);
});

test("a free coupon still redeems before the database update", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({ status: "missing" });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, free, 5);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(s.row?.data.redeemedCouponIds, [1, 2]);
});

test("a free coupon goes through the server once it exists", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({ status: "redeemed", data: { ...empty(), redeemedCouponIds: [1, 2] } });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, free, 5);
  assert.equal(result.status, "redeemed");
  assert.deepEqual(srv.calls, [{ key: "default:2", total: 5 }]);
  assert.equal(s.writes.length, 0);
});

test("a server error is not retried as a free browser write", async () => {
  const s = makeStore({ ...empty(), redeemedCouponIds: [1] });
  const srv = serverSays({ status: "error" });
  const result = await redeemCouponWith({ store: s.store, server: srv.server }, free, 5);
  assert.equal(result.status, "error");
  assert.equal(s.writes.length, 0);
});

test("the server's unknown and already answers pass through", async () => {
  const s = makeStore(null);
  const unknown = await redeemCouponWith(
    { store: s.store, server: serverSays({ status: "unknown_coupon" }).server }, priced, 5);
  assert.equal(unknown.status, "unknown_coupon");
  const already = await redeemCouponWith(
    { store: s.store, server: serverSays({ status: "already", data: empty() }).server }, priced, 5);
  assert.equal(already.status, "already");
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
    "Zoo Day 🦁".replace(/[^\x00-\x7f]/g, ""),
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
