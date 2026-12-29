/**
 * Test cases for the year in Wrapped, its default labels and its sample data.
 * Written BEFORE the change (public readiness items 3, 4 and 6).
 *
 *   node src/utils/wrappedYear.check.ts
 *
 * "Year in Review · 2025" was typed into the code. The year now comes from the
 * couple's own stamps, then their plan's date; with neither, there is no year.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as copy from "../components/wrapped/copy.ts";
import { computeWrappedStats } from "./wrappedStats.ts";

const read = (path: string): string => readFileSync(path, "utf8");
// The new functions, looked up by name so each case fails by itself until they exist.
const { introWords, withoutOldDefaults } = copy as unknown as {
  introWords: (intro: typeof D.intro, year: number | null) => typeof D.intro;
  withoutOldDefaults: (intro: Partial<typeof D.intro> | undefined) => Partial<typeof D.intro> | undefined;
};
const D = copy.WRAPPED_TEMPLATE_DEFAULTS;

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

const stamp = (at: string, title = "Cafe") => ({ time: "9:00 AM", title, checkedAt: at });
const yearOf = (...args: unknown[]) =>
  (computeWrappedStats as unknown as (...a: unknown[]) => { year: number | null })(...args).year;

test("the year is the year of the couple's stamps", () => {
  assert.equal(yearOf([stamp("2024-03-01T04:00:00Z")], [], 0, null), 2024);
  assert.equal(yearOf([stamp("2026-08-30T04:00:00Z")], [], 0, "2027-01-01"), 2026);
});
test("just past midnight on New Year's Day is still the night before", () => {
  const at = new Date(2027, 0, 1, 0, 30).toISOString();
  assert.equal(yearOf([stamp(at)], [], 0, null), 2026);
});
test("no stamps yet: the year of the plan's date", () => {
  assert.equal(yearOf([], [], 0, "2027-02-14"), 2027);
});
test("no stamps and no date: no year, never a made-up one", () => {
  assert.equal(yearOf([], [], 0, null), null);
  assert.equal(yearOf([], [], 0), null);
  assert.equal(yearOf([], [], 0, "soon"), null);
});

test("the intro label carries that year", () => {
  assert.equal(introWords(D.intro, 2026).eyebrow, "Year in Review · 2026");
  assert.equal(introWords(D.intro, 2026).heading.emphasis, "our 2026");
});
test("with no year the label is 'Your day, wrapped'", () => {
  const words = introWords(D.intro, null);
  assert.equal(words.eyebrow, "Your day, wrapped");
  assert.equal(words.heading.emphasis, "our day");
  assert.doesNotMatch(JSON.stringify(words), /\{year\}|\d{4}/);
});
test("{year} works in every part of a couple's own heading", () => {
  const own = { ...D.intro, eyebrow: "Our {year} adventure", heading: { before: "Best of {year}: ", emphasis: "us", after: " in {year}" } };
  const words = introWords(own, 2026);
  assert.equal(words.eyebrow, "Our 2026 adventure");
  assert.deepEqual(words.heading, { before: "Best of 2026: ", emphasis: "us", after: " in 2026" });
  const without = introWords(own, null);
  assert.equal(without.eyebrow, "Our adventure", "their own line stays, minus the year");
  assert.doesNotMatch(JSON.stringify(without), /\{year\}/);
});
test("an intro line a couple wrote stays word for word", () => {
  const own = { ...D.intro, eyebrow: "Since 2025, baby", heading: { before: "Ready to review ", emphasis: "our love notes", after: "?" } };
  for (const year of [2026, null]) {
    assert.equal(introWords(own, year).eyebrow, "Since 2025, baby");
    assert.equal(introWords(own, year).heading.emphasis, "our love notes");
  }
});
test("the old fixed '2025' that a save copied along isn't taken for a couple's own words", () => {
  const saved = { eyebrow: "Year in Review · 2025", heading: { before: "Ready to review ", emphasis: "our love notes", after: "?" }, hint: "Tap", mockHint: "" };
  const kept = withoutOldDefaults(saved)!;
  assert.equal(kept.eyebrow, D.intro.eyebrow);
  assert.equal(kept.heading!.emphasis, "our love notes");
  assert.equal(kept.hint, "Tap");
  assert.equal(withoutOldDefaults({ ...saved, heading: { before: "Ready to review ", emphasis: "our 2025", after: "?" } })!.heading!.emphasis, D.intro.heading.emphasis);
  assert.equal(withoutOldDefaults(undefined), undefined);
  assert.match(read("src/utils/wrappedTemplate.ts"), /withoutOldDefaults\(saved\.intro\)/);
});

test("the default labels are clear English", () => {
  assert.equal(D.topMoment.eyebrow, "Most photographed stop");
  assert.equal(D.receipt.footer, "Thank you");
  assert.doesNotMatch(JSON.stringify(D), /kemuncak|makasih|2025/i);
});
test("the sample day has no personal names", () => {
  assert.doesNotMatch(JSON.stringify(copy.MOCK_STATS), /mochi|melon/i);
  assert.ok(copy.MOCK_STATS.receiptItems.some((item) => item.title === "Corner café"));
});

test("no screen of Wrapped has 2025 typed in", () => {
  for (const file of [
    "src/components/WrappedTeaserCard.tsx",
    "src/components/wrapped/ShareCardSlide.tsx",
    "src/components/wrapped/slides.tsx",
    "src/pages/WrappedPage.tsx",
  ]) assert.doesNotMatch(read(file), /2025/, file);
});
test("the page, the card and the share picture all read the couple's year", () => {
  assert.match(read("src/components/wrapped/slides.tsx"), /introWords\(copy\.intro, stats\.year\)/);
  assert.match(read("src/components/WrappedTeaserCard.tsx"), /Your day, wrapped/);
  assert.match(read("src/components/wrapped/ShareCardSlide.tsx"), /stats\.year/);
  assert.match(read("src/pages/WrappedPage.tsx"), /stats\.year/);
  assert.match(read("src/hooks/useWrappedStats.ts"), /livePlan/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
