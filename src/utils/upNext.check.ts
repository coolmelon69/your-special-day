/**
 * Tests for which stop says "Up next". Written before the change.
 *
 *   node src/utils/upNext.check.ts
 *
 * It started at Breakfast Quest and moved one place on with each check-in. Now
 * that stops go by time, one before 9 AM would have been passed over for good.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const up = await import("./upNext.ts").catch(() => null);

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
/** "x" is collected, "a" is what the saved row calls active, "." is neither. */
const stops = (s: string) => [...s].map((c, i) => ({ title: `Stop ${i}`, isPast: c === "x", isActive: c === "a" }));
const next = (s: string) => up!.markUpNext(stops(s)).map((t) => (t.isPast ? "x" : t.isActive ? "a" : ".")).join("");

test("it is the first stop not collected yet", () => {
  assert.equal(next(".a.."), "a...");
  assert.equal(next("xa.."), "xa..");
  assert.equal(next("x.xa"), "xax.");
});
test("one that was never marked still gets its turn", () => {
  assert.equal(next("xx.."), "xxa.");
  assert.equal(next("...."), "a...");
});
test("only one at a time, and none once all are collected", () => {
  assert.equal(next("aa.a"), "a...");
  assert.equal(next("xxxx"), "xxxx");
  assert.equal(next(""), "");
});
test("a collected stop that the saved row still calls active is not up next", () => {
  const [first, second] = up!.markUpNext([{ isPast: true, isActive: true }, { isPast: false, isActive: false }]);
  assert.deepEqual([first.isActive, second.isActive], [false, true]);
});
test("stops that don't change are the same objects, so nothing redraws for nothing", () => {
  const list = stops("xa.");
  up!.markUpNext(list).forEach((stop, i) => assert.equal(stop, list[i]));
});
test("it is worked out for the screen only: what is synced stays what was saved", () => {
  const context = readFileSync("src/contexts/AdventureContext.tsx", "utf8");
  assert.equal(context.match(/markUpNext\(/g)?.length, 1);
  assert.match(context, /const shownItinerary = useMemo\(\(\) => markUpNext\(itineraryState\), \[itineraryState\]\);/);
  assert.match(context, /itineraryState: stopsStatus === "ready" \? shownItinerary : NO_STOPS,/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
