/**
 * Test cases for the second public-readiness list. Written BEFORE the change.
 *
 *   node src/utils/publicPolish.check.ts
 *
 * Reads the files the app ships. What each screen shows, and to whom, is
 * tested on the running app; this keeps the old wording from coming back.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { SAMPLE_COUPONS, SAMPLE_STOPS } from "./sampleDay.ts";

const shipped = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => `src/${f.split("\\").join("/")}`)
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
const read = (file: string) => readFileSync(file, "utf8");
const linesOf = (file: string) =>
  read(file)
    .replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "")
    .split("\n")
    .filter((line) => !/^\s*\/\/|console\.|new Error\(/.test(line));
const find = (pattern: RegExp) =>
  shipped.flatMap((file) => linesOf(file).filter((l) => pattern.test(l)).map((l) => `${file}: ${l.trim().slice(0, 90)}`));
const none = (pattern: RegExp) => {
  const hits = find(pattern);
  assert.equal(hits.length, 0, `${hits.length} left: ${hits.join(" | ")}`);
};

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n").slice(0, 3).join("\n        ")}`);
  }
};

test("1 the old name is gone from the whole app", () => none(/hehe\b/i));
test("2 nothing calls the app a demo", () => none(/live demo/i));
test("3 no label, title or sentence says admin", () =>
  none(/admin panel|admin login|admin sections|>\s*Admin\b|"Admin"|^\s*Admin\s*$|the admin\b(?! (page|session))|>ADMIN</i));
test("8 no riddle for typing a code", () => none(/won't read\?|Pull to type|Type the code instead/));
test("13 no game wording for linking a partner in the diary", () => none(/Pair on the trainer card/));

test("6 the samples: six stops and three coupons, none of them a built-in one", () => {
  assert.equal(SAMPLE_STOPS.length, 6);
  assert.equal(new Set(SAMPLE_STOPS.map((s) => `${s.time}-${s.title}`)).size, 6);
  assert.deepEqual(SAMPLE_COUPONS.map((c) => [c.id, c.requiredStamps]), [[1, 1], [2, 2], [3, 3]]);
  const builtIn = read("src/components/TimelineSection.tsx") + read("src/components/admin/CouponsManager.tsx");
  for (const { title } of [...SAMPLE_STOPS, ...SAMPLE_COUPONS]) assert.ok(!builtIn.includes(`title: "${title}"`), title);
});
test("6 the samples speak for nobody, and point at no one's own place", () => {
  const words = [...SAMPLE_STOPS, ...SAMPLE_COUPONS].map((s) => `${s.title} ${s.description}`).join(" ");
  assert.doesNotMatch(words, /\bour\b|birthday|zoo negara/i);
  for (const stop of SAMPLE_STOPS) assert.deepEqual([stop.location.latitude, stop.location.longitude], [3.139, 101.6869]);
});
test("6 the built-in stops and coupons that accounts use haven't moved", () => {
  const stops = read("src/components/TimelineSection.tsx");
  for (const title of ["Breakfast Quest", "Flower Gathering", "Feast Time", "Memory Capture", "Melody Hour", "Starlight Banquet"]) assert.ok(stops.includes(`title: "${title}"`), title);
  for (const file of ["src/contexts/AdventureContext.tsx", "src/components/admin/CouponsManager.tsx"])
    for (const title of ["Free Zoo Negara Entry", "Dinner Choice", "Movie Pick"]) assert.ok(read(file).includes(`title: "${title}"`), `${file}: ${title}`);
});
test("7 a coupon really opens at its own number of stamps, in the app and in the database", () => {
  assert.match(read("src/components/GiftCouponsSection.tsx"), /completedStamps >= coupon\.requiredStamps/);
  assert.match(read("sql/server-stamps/2026-12-28-1-server-stamps.sql"), /my_stamp_count\(\) < v_needs/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
