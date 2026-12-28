/**
 * Tests that stamps and spent coupons are changed by the server, not written
 * by the browser. Written before the change.
 *
 *   node src/utils/serverStamps.check.ts
 *
 * The database half is tested by sql/server-stamps/run-local.sh. This is the
 * site's half: it never writes the two tables, it sends where the phone is, it
 * keeps that with a stamp waiting for signal, and the lists the database holds
 * a copy of stay in step with the ones here.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as queue from "./offlineQueue.ts";

const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const code = walk("src").filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
const sql = read("sql/server-stamps/2026-12-28-1-server-stamps.sql");
const settleCollect = (queue as Record<string, unknown>).settleCollect as (reply: unknown) => queue.ExecResult;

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

// ─── the browser doesn't write them ───
for (const table of ["stamps_progress", "coupon_achievements"]) {
  test(`nothing in the site writes ${table}`, () => {
    const writes = code.flatMap((f) =>
      [...read(f).matchAll(new RegExp(`from\\(\\s*"${table}"\\s*\\)\\s*\\.(insert|upsert|update|delete)`, "g"))].map((m) => `${f}: ${m[1]}`));
    assert.deepEqual(writes, []);
  });
}
test("a redeem doesn't send how many coupons there are", () => {
  assert.doesNotMatch(read("src/utils/supabaseSync.ts"), /p_total_coupons/);
});
test("and has no way round the server", () => {
  assert.doesNotMatch(code.map(read).join("\n"), /saveCouponRowIfUnchanged|redeemWith\(/);
});

// ─── where the phone was ───
const PLACE = { latitude: 3.12, longitude: 101.46 };
const op = (over: object = {}) =>
  ({ id: "a", kind: "stamp", stampKey: "1:00PM-Cafe", checkedAt: "2026-12-28T05:00:00.000Z", at: 1, attempts: 0, ...over }) as queue.StampOp;
test("the place stays with a stamp that waits for signal", () => {
  const saved = queue.parseQueue(queue.serializeQueue(queue.enqueue(queue.emptyQueue(), op({ place: PLACE }))));
  assert.deepEqual((saved.ops[0] as { place?: unknown }).place, PLACE);
});
test("queued twice, the place is kept", () => {
  const twice = (first: object, second: object) =>
    (queue.enqueue(queue.enqueue(queue.emptyQueue(), op(first)), op(second)).ops[0] as { place?: unknown }).place;
  assert.deepEqual(twice({ place: PLACE }, {}), PLACE);
  assert.deepEqual(twice({}, { place: PLACE }), PLACE);
});
test("the location check hands on the place it measured", () => {
  assert.match(read("src/components/TimelineSection.tsx"), /isAtLocation,\s*\n\s*distance: [^\n]*\n\s*place: \{ latitude: userLat, longitude: userLon \}/);
});
test("collecting sends the stop, the time and the place", () => {
  const call = /rpc\("collect_stamp", (\{[\s\S]*?\})\)/.exec(read("src/utils/offlineSync.ts"))?.[1] ?? "";
  for (const name of ["p_stamp_key", "p_collected_at", "p_latitude", "p_longitude", "p_image_url", "p_next_key"]) assert.match(call, new RegExp(`${name}:`));
});

// ─── what the answer means ───
test("collected, or reset since, is done", () => {
  assert.deepEqual(settleCollect({ data: "collected", error: null, status: 200 }), { ok: true });
  assert.deepEqual(settleCollect({ data: "reset", error: null, status: 200 }), { ok: true });
});
test("a refusal is final, so the person is told", () => {
  for (const data of ["too_far", "no_place", "unknown_stop", null]) {
    const r = settleCollect({ data, error: null, status: 200 });
    assert.equal(r.ok === false && queue.classifyFailure(r.error), "give-up");
  }
});
test("no signal, and a database that isn't updated yet, keep the stamp waiting", () => {
  for (const reply of [
    { data: null, error: { message: "Failed to fetch" }, status: 0 },
    { data: null, error: { message: "busy" }, status: 503 },
    { data: null, error: { code: "PGRST202", message: "no function" }, status: 404 },
  ]) {
    const r = settleCollect(reply);
    assert.equal(r.ok === false && queue.classifyFailure(r.error), "retry");
  }
});

// ─── the database's copies ───
test("the built-in stops' places match the database's", () => {
  const items = read("src/components/TimelineSection.tsx").split("export const initialItinerary")[1].split("\n];")[0];
  const stops = [...items.matchAll(/time: "([^"]+)",\s*title: "([^"]+)"[\s\S]*?latitude: ([\d.]+)[\s\S]*?longitude: ([\d.]+)[\s\S]*?radius: (\d+)/g)];
  assert.equal(stops.length, 6);
  for (const [, time, title, lat, lng, radius] of stops) {
    assert.ok(sql.includes(`('${time}-${title}', ${lat}, ${lng})`), `${title} is somewhere else in the database`);
    assert.equal(radius, "100");
  }
});
test("the built-in coupons need as many stamps as the database asks for", () => {
  const context = read("src/contexts/AdventureContext.tsx");
  const needs = [...context.matchAll(/id: (\d),\s*title: "[^"]+",[\s\S]*?requiredStamps: (\d)/g)];
  assert.ok(needs.length >= 3);
  for (const [, id, stamps] of needs) assert.equal(id, stamps);
  assert.match(sql, /v_needs := v_number;/);
});

// ─── what people are told ───
test("the privacy page says the location is sent to check in, and not saved", () => {
  const location = read("src/utils/privacyPolicy.ts").split('id: "location"')[1]?.split("id: ")[0] ?? "";
  assert.match(location, /sends? (your location|it) to our server/);
  assert.match(location, /never saved|not saved/);
  assert.doesNotMatch(location, /isn't sent anywhere/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
