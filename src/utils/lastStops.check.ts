/**
 * The last stops this phone showed an account, and who a page load belongs to
 * before the sign-in has been checked. Run: node src/utils/lastStops.check.ts
 *
 * Why: every reload used to start on the built-in stops, and a couple saw them
 * for a few seconds before their own.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forgetLastStops, LAST_STOPS_KEY, readLastStops, saveLastStops, stopsStatusOf } from "./lastStops.ts";
import { savedAccount } from "./authUser.ts";

const phone = () => {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
};
const plan = { id: "original", name: "Original plan" };
const stops = [
  { time: "8:15 AM", title: "Our Bakery", isPast: true, isActive: false, checkedAt: "2026-01-02T00:00:00Z", imageUrl: "https://signed/photo?token=1" },
  { time: "9:15 AM", title: "Our Lake", isPast: false, isActive: true },
];

// ---- the copy
{
  const p = phone();
  assert.equal(readLastStops(p, "ana"), null, "a phone that never showed any");
  saveLastStops(p, "ana", { plan, stops });
  const back = readLastStops<(typeof stops)[number], typeof plan>(p, "ana");
  assert.deepEqual(back?.plan, plan);
  assert.deepEqual(back?.stops.map((s) => [s.title, s.isPast, s.isActive]), [["Our Bakery", true, false], ["Our Lake", false, true]]);
  assert.doesNotMatch([...p.kept.values()].join(), /token=/, "photo links open without a sign-in, so they aren't kept");

  assert.equal(readLastStops(p, "ben"), null, "someone else's stops are never handed over");
  saveLastStops(p, "ben", { plan, stops: [stops[1]] });
  assert.equal(readLastStops(p, "ana"), null, "one account at a time");
  assert.equal(p.kept.size, 1);

  saveLastStops(p, "ben", { plan, stops: [] });
  assert.deepEqual(readLastStops(p, "ben")?.stops, [], "a plan with no stops is a plan, not a missing copy");

  forgetLastStops(p);
  assert.equal(p.kept.size, 0);
}

// ---- a broken copy or no storage is no copy, never a crash
for (const bad of ["", "{", "null", "[]", '{"userId":"ana"}', '{"userId":"ana","plan":{},"stops":[]}', '{"userId":"ana","plan":{"id":"x"},"stops":[{"time":1}]}']) {
  const p = phone();
  p.kept.set(LAST_STOPS_KEY, bad);
  assert.equal(readLastStops(p, "ana"), null, bad);
}
assert.equal(readLastStops(null, "ana"), null);
assert.doesNotThrow(() => saveLastStops(null, "ana", { plan, stops }));
assert.doesNotThrow(() => forgetLastStops(null));
const full = { ...phone(), setItem: () => { throw new Error("QuotaExceededError"); } };
assert.doesNotThrow(() => saveLastStops(full, "ana", { plan, stops }));

// ---- what a page may show
const at = (now: Partial<Parameters<typeof stopsStatusOf>[0]>) =>
  stopsStatusOf({ userId: null, stopsFor: null, failedFor: null, guestStopsShown: false, ...now });
assert.equal(at({}), "loading", "nobody knows yet who this is: not the built-in stops");
assert.equal(at({ guestStopsShown: true }), "ready");
assert.equal(at({ userId: "ana" }), "loading");
assert.equal(at({ userId: "ana", guestStopsShown: true }), "loading", "the signed-out list is never a signed-in one");
assert.equal(at({ userId: "ana", stopsFor: "ben" }), "loading", "someone else's list isn't theirs");
assert.equal(at({ userId: "ana", failedFor: "ben" }), "loading");
assert.equal(at({ userId: "ana", failedFor: "ana" }), "failed");
assert.equal(at({ userId: "ana", stopsFor: "ana", failedFor: "ana" }), "ready", "their last known stops beat a message");

// ---- who this phone says is signed in, before the server has answered
{
  const p = phone();
  assert.equal(savedAccount(p, "sb-x-auth-token"), null);
  p.kept.set("sb-x-auth-token", JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: 1, user: { id: "ana", email: "a@x" } }));
  assert.equal(savedAccount(p, "sb-x-auth-token")?.id, "ana", "a sign-in that has run out can still be renewed");
  assert.equal(savedAccount(p, "sb-y-auth-token"), null, "another project's sign-in isn't ours");
  for (const bad of ["{", "null", "{}", '{"user":{}}', '{"user":{"id":"ana"}}']) {
    p.kept.set("sb-x-auth-token", bad);
    assert.equal(savedAccount(p, "sb-x-auth-token"), null, bad);
  }
  assert.equal(savedAccount(null, "sb-x-auth-token"), null);
}

// ---- every page that shows stops waits for them
for (const file of [
  "src/pages/StampsPage.tsx",
  "src/pages/MemoryBookPage.tsx",
  "src/pages/WrappedPage.tsx",
  "src/pages/CouponsPage.tsx",
  "src/pages/CameraPage.tsx",
  "src/pages/ScanQRPage.tsx",
  "src/pages/TrainerCardPage.tsx",
  "src/components/admin/AdminContents.tsx",
]) {
  assert.match(readFileSync(file, "utf8"), /stopsStatus/, `${file} must not show stops before they are the right ones`);
}

console.log("lastStops: all checks passed");
