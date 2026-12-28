/**
 * Tests for the order stops are shown in. Written before the change.
 *
 *   node src/utils/stopTime.check.ts
 *
 * With no order of their own chosen, a couple's stops came after all six
 * built-in ones, in the order they were typed in, so 10:30 AM sat behind 9 PM.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { buildJourney, createPlan, type JourneyCustomStamp, type JourneyStop } from "./datePlans.ts";

const clock = await import("./stopTime.ts").catch(() => null);
const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");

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

/** What people type, and the minute of the date it means. The database reads
 *  times too, so sql/stop-order/stop-order.test.sql holds the same list. */
const TIMES: [string, number | null][] = [
  ["9:00 AM", 540],
  ["10:30 am", 630],
  ["1:15PM", 795],
  ["7:50pm", 1190],
  ["12:30PM", 750],
  ["8PM+", 1200],
  ["8.45 p.m.", 1245],
  ["19:30", 1170],
  ["12:00AM", 1440],
  ["1:30 AM", 1530],
  ["4:59 AM", 1739],
  ["5:00 AM", 300],
  ["2:00PM - 4:00PM", 840],
  // Pasted times can hold spaces that only look like spaces.
  ["9:00\u202fPM", 1260],
  ["9:00\u00a0PM", 1260],
  ["8PM晚上", 1200],
  ["8PMé", 1200],
  ["13:00 PM", null],
  ["8 pmx", null],
  ["25:00", null],
  ["10:75", null],
  ["7", null],
  ["After Dinner", null],
  ["(Optional)", null],
  ["???", null],
  ["OR", null],
  ["", null],
];

test("reads the times people really type", () => {
  for (const [text, minutes] of TIMES) assert.equal(clock!.clockMinutes(text), minutes, JSON.stringify(text));
});
test("the database's test has the same list", () => {
  const sql = read("sql/stop-order/stop-order.test.sql");
  for (const [text, minutes] of TIMES) assert.ok(sql.includes(`('${text}', ${minutes ?? "null"})`), text);
});

const BUILT_IN: JourneyStop[] = [
  ["9:00 AM", "Breakfast Quest"], ["11:00 AM", "Flower Gathering"], ["1:00 PM", "Feast Time"],
  ["3:30 PM", "Memory Capture"], ["6:00 PM", "Melody Hour"], ["9:00 PM", "Starlight Banquet"],
].map(([time, title]) => ({ time, title, description: "", sprite: "x", isActive: false, isPast: false }));
const own = (...times: string[]): JourneyCustomStamp[] =>
  times.map((time, i) => ({ id: `c${i}`, time, title: `Own ${i}`, description: "", sprite: "x", isPast: false }));
const noOrder = createPlan({ name: "No order" });
const times = (customStamps: JourneyCustomStamp[], plan = noOrder) =>
  buildJourney({ defaults: BUILT_IN, customStamps, plan }).map((s) => s.time);

test("the tester's stops come out in the order of the day", () => {
  assert.deepEqual(times(own("10:30 am", "10:00AM", "7:30PM", "7:50pm", "2:00PM", "12:00AM")), [
    "9:00 AM", "10:00AM", "10:30 am", "11:00 AM", "1:00 PM", "2:00PM", "3:30 PM", "6:00 PM", "7:30PM", "7:50pm", "9:00 PM", "12:00AM",
  ]);
});
test("a stop with no clock time stays behind the one it was added after", () => {
  assert.deepEqual(times(own("4:30PM", "OR", "3:00PM", "AFTER EAT", "8PM+", "After Dinner")), [
    "9:00 AM", "11:00 AM", "1:00 PM", "3:00PM", "AFTER EAT", "3:30 PM", "4:30PM", "OR", "6:00 PM", "8PM+", "After Dinner", "9:00 PM",
  ]);
});
test("two stops at the same time keep the order they were added in", () => {
  const titles = buildJourney({ defaults: [], customStamps: own("2:00PM", "2 PM", "14:00"), plan: noOrder }).map((s) => s.title);
  assert.deepEqual(titles, ["Own 0", "Own 1", "Own 2"]);
});
test("a journey of nothing but untimed stops is left as it was", () => {
  assert.deepEqual(buildJourney({ defaults: [], customStamps: own("OR", "???", "(Optional)"), plan: noOrder }).map((s) => s.time), ["OR", "???", "(Optional)"]);
});
test("an order the owner chose stays theirs, however the times read", () => {
  const plan = createPlan({ name: "Mine", stopOrder: ["custom:c1", "default:Starlight Banquet", "custom:c0"] });
  const shown = times(own("7:00PM", "10:00PM"), plan);
  assert.deepEqual(shown.slice(0, 3), ["10:00PM", "9:00 PM", "7:00PM"]);
  assert.deepEqual(shown.slice(3), ["9:00 AM", "11:00 AM", "1:00 PM", "3:30 PM", "6:00 PM"], "and stops added since still go last, as the admin page lists them");
});
test("hidden stops don't pull their neighbours about in the admin list", () => {
  // The site leaves hidden stops out before it sorts, the admin page keeps them.
  const all = [{ t: "10:00 AM" }, { t: "6:00 PM", hidden: true }, { t: "(Optional)" }, { t: "2:00 PM" }];
  const order = (items: typeof all) => clock!.byTimeOfDay(items, (i) => i.t, (i) => !i.hidden).filter((i) => !i.hidden).map((i) => i.t);
  assert.deepEqual(order(all), ["10:00 AM", "(Optional)", "2:00 PM"]);
  assert.deepEqual(order(all.filter((i) => !i.hidden)), order(all));
});
test("the admin page lists the stops in the same order as the site", () => {
  const manager = read("src/components/admin/StampsManager.tsx");
  assert.match(manager, /byTimeOfDay\(/);
  assert.match(manager, /stampOrder\.length > 0/, "only while no order is saved");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
