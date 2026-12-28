/**
 * Tests for the hours in Wrapped. Written before the change.
 *
 *   node src/utils/wrappedDay.check.ts
 *
 * They ran from the first stamp ever to the last, so stamps from two dates four
 * months apart read as "You were out for 2897h 44m". They are now one date day:
 * the one with the most stamps, and the later one when two are level.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as stats from "./wrappedStats.ts";
import type { StampLike } from "../types/wrapped.ts";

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

/** Stamps pressed at these times on the phone's own clock. */
const stamps = (...at: string[]): StampLike[] =>
  at.map((when, i) => ({ time: "9:00 AM", title: `Stop ${i}`, checkedAt: new Date(when).toISOString() }));
const wrapped = (...at: string[]) => stats.computeWrappedStats(stamps(...at), [], 0);
const clock = (ms: number | null) => { const d = new Date(ms!); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

const DATE = ["2026-08-30T14:00", "2026-08-30T17:03", "2026-08-30T21:36"];

test("one day is measured from its first stamp to its last", () => {
  assert.equal(wrapped(...DATE).spanMinutes, 456);
  assert.equal(wrapped(...DATE).longestGapMinutes, 273);
});
test("a stamp from months later doesn't stretch it", () => {
  const s = wrapped(...DATE, "2026-12-28T19:28");
  assert.deepEqual([s.spanMinutes, s.longestGapMinutes], [456, 273]);
  assert.deepEqual([clock(s.firstStampAt), clock(s.lastStampAt)], ["8/30 14:00", "8/30 21:36"]);
});
test("nor does one from weeks before", () => {
  assert.equal(wrapped("2026-08-08T23:39", ...DATE).spanMinutes, 456);
});
test("a date that runs past midnight is still one day", () => {
  const s = wrapped(...DATE, "2026-08-31T00:54");
  assert.deepEqual([s.spanMinutes, s.longestGapMinutes, clock(s.lastStampAt)], [654, 273, "8/31 0:54"]);
});
test("an early start the next morning is another day", () => {
  assert.equal(wrapped(...DATE, "2026-08-31T05:30").spanMinutes, 456);
});
test("the day with the most stamps is the date, even when it wasn't the last", () => {
  assert.equal(wrapped(...DATE, "2026-09-05T10:00", "2026-09-05T11:00").spanMinutes, 456);
});
test("level days: the later one", () => {
  assert.equal(wrapped("2026-08-30T10:00", "2026-08-30T12:00", "2026-09-05T10:00", "2026-09-05T11:00").spanMinutes, 60);
});
test("the rest of Wrapped still counts everything", () => {
  const s = wrapped(...DATE, "2026-12-28T19:28");
  assert.deepEqual([s.stampsCollected, s.receiptItems.length], [4, 4]);
});
test("the slide has words for a day with one stamp, or all at once", () => {
  assert.equal(stats.timeOutWords(0), "less than a minute");
  assert.equal(stats.timeOutWords(456), "7h 36m");
  assert.match(readFileSync("src/components/wrapped/slides.tsx", "utf8"), /duration: timeOutWords\(stats\.spanMinutes\)/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
