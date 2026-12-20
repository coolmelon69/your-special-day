/**
 * Test cases for multiple, reusable date plans. Written BEFORE the feature.
 *
 *   node src/utils/datePlans.check.ts
 *
 * Today the app holds exactly one journey per scope: the default itinerary
 * plus custom stamps, ordered by admin_settings.stamp_order, with progress in
 * stamps_progress keyed by `${time}-${title}`. These cases pin down the pure
 * rules for turning that into many saved plans that can be reused later,
 * without losing the journey (or the progress) that already exists.
 *
 * `datePlans.ts` does not exist yet, so this file fails until it is built.
 * Like coupleScope.ts, the module must stay client-free so it runs under
 * plain `node` with no Supabase or Vite.
 */
import assert from "node:assert/strict";
import {
  LEGACY_PLAN_ID,
  createPlan,
  duplicatePlan,
  renamePlan,
  archivePlan,
  pickActivePlan,
  sortPlans,
  planProgressKey,
  progressRowsForPlan,
  buildJourney,
  planFromLegacySettings,
  type DatePlan,
  type JourneyStop,
  type JourneyCustomStamp,
} from "./datePlans.ts";

let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${label}`);
    throw error;
  }
};

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

const stop = (title: string, time = "9:00 AM"): JourneyStop => ({
  time,
  title,
  description: `${title} description`,
  sprite: "coffee",
  isActive: false,
  isPast: false,
});

const custom = (id: string, title: string, time = "2:00 PM", hidden = false): JourneyCustomStamp => ({
  id,
  time,
  title,
  description: `${title} description`,
  sprite: "flower",
  isPast: false,
  hidden,
});

const defaults = [stop("Breakfast Quest", "9:00 AM"), stop("Flower Gathering", "11:00 AM"), stop("Sunset Picnic", "6:00 PM")];

// --- 1. Creating a plan -----------------------------------------------------
test("TC1.1 new plan trims its name and keeps the date", () => {
  const plan = createPlan({ name: "  Anniversary  ", date: "2027-02-14", now: NOW });
  assert.equal(plan.name, "Anniversary");
  assert.equal(plan.date, "2027-02-14");
  assert.equal(plan.archived, false);
  assert.equal(plan.createdAt, NOW);
  assert.equal(plan.updatedAt, NOW);
});

test("TC1.2 an empty or blank name is refused", () => {
  assert.throws(() => createPlan({ name: "", now: NOW }));
  assert.throws(() => createPlan({ name: "   ", now: NOW }));
});

test("TC1.3 the date is optional, and a bad date is refused", () => {
  assert.equal(createPlan({ name: "Someday", now: NOW }).date, null);
  assert.throws(() => createPlan({ name: "Bad", date: "14/02/2027", now: NOW }));
  assert.throws(() => createPlan({ name: "Bad", date: "2027-02-30", now: NOW }));
});

test("TC1.4 every plan gets its own id, never the legacy id", () => {
  const a = createPlan({ name: "A", now: NOW });
  const b = createPlan({ name: "B", now: NOW });
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.id, LEGACY_PLAN_ID);
});

test("TC1.5 a plan can start with a chosen stop order", () => {
  const plan = createPlan({ name: "Short day", stopOrder: ["default:Sunset Picnic"], now: NOW });
  assert.deepEqual(plan.stopOrder, ["default:Sunset Picnic"]);
  assert.deepEqual(plan.disabledDefaults, []);
});

// --- 2. Reusing a plan later --------------------------------------------------
const source: DatePlan = createPlan({
  name: "Birthday 2026",
  date: "2026-08-30",
  stopOrder: ["default:Flower Gathering", "custom:c1", "default:Breakfast Quest"],
  disabledDefaults: ["Sunset Picnic"],
  now: NOW,
});

test("TC2.1 duplicating copies the stops and order into a new plan", () => {
  const copy = duplicatePlan(source, { date: "2027-08-30", now: NOW + 1000 });
  assert.notEqual(copy.id, source.id);
  assert.deepEqual(copy.stopOrder, source.stopOrder);
  assert.deepEqual(copy.disabledDefaults, source.disabledDefaults);
  assert.equal(copy.date, "2027-08-30");
  assert.equal(copy.copiedFrom, source.id);
  assert.equal(copy.archived, false);
});

test("TC2.2 the copy gets a default name, or the one given", () => {
  assert.equal(duplicatePlan(source, { now: NOW }).name, "Birthday 2026 (copy)");
  assert.equal(duplicatePlan(source, { name: "Birthday 2027", now: NOW }).name, "Birthday 2027");
});

test("TC2.3 editing the copy never changes the original", () => {
  const copy = duplicatePlan(source, { now: NOW });
  copy.stopOrder.push("default:Sunset Picnic");
  copy.disabledDefaults.length = 0;
  assert.equal(source.stopOrder.length, 3);
  assert.deepEqual(source.disabledDefaults, ["Sunset Picnic"]);
});

test("TC2.4 a copy starts with no progress from the original", () => {
  const copy = duplicatePlan(source, { now: NOW });
  const rows = [{ stamp_key: planProgressKey(source, stop("Breakfast Quest")), is_past: true }];
  assert.equal(progressRowsForPlan(rows, copy).length, 0);
  assert.equal(progressRowsForPlan(rows, source).length, 1);
});

// --- 3. Progress belongs to one plan ------------------------------------------
const legacy = planFromLegacySettings({ stampOrder: [], disabledDefaultStamps: [] }, NOW);

test("TC3.1 the legacy plan keeps the old progress key, so nothing is lost", () => {
  assert.equal(planProgressKey(legacy, stop("Breakfast Quest", "9:00 AM")), "9:00 AM-Breakfast Quest");
});

test("TC3.2 a new plan's progress key carries the plan id", () => {
  assert.equal(planProgressKey(source, stop("Breakfast Quest", "9:00 AM")), `${source.id}:9:00 AM-Breakfast Quest`);
});

test("TC3.3 the same stop in two plans gets two separate progress keys", () => {
  const other = createPlan({ name: "Other", now: NOW });
  assert.notEqual(planProgressKey(source, stop("Breakfast Quest")), planProgressKey(other, stop("Breakfast Quest")));
});

test("TC3.4 progress rows are split by plan", () => {
  const other = createPlan({ name: "Other", now: NOW });
  const rows = [
    { stamp_key: "9:00 AM-Breakfast Quest", is_past: true },
    { stamp_key: `${source.id}:11:00 AM-Flower Gathering`, is_past: true },
    { stamp_key: `${other.id}:9:00 AM-Breakfast Quest`, is_past: false },
  ];
  assert.deepEqual(progressRowsForPlan(rows, legacy).map((r) => r.stamp_key), ["9:00 AM-Breakfast Quest"]);
  assert.deepEqual(progressRowsForPlan(rows, source).map((r) => r.stamp_key), [`${source.id}:11:00 AM-Flower Gathering`]);
  assert.equal(progressRowsForPlan(rows, other).length, 1);
});

// --- 4. Building the journey for a plan ----------------------------------------
// One shared function replaces the two copies of this logic in AdventureContext.
const customs = [custom("c1", "Movie Night", "8:00 PM"), custom("c2", "Secret Stop", "10:00 PM", true), custom("c3", "Dessert Run", "9:00 PM")];

test("TC4.1 stops follow the plan's order", () => {
  const journey = buildJourney({ defaults, customStamps: customs, plan: source });
  assert.deepEqual(journey.slice(0, 3).map((s) => s.title), ["Flower Gathering", "Movie Night", "Breakfast Quest"]);
});

test("TC4.2 disabled defaults and hidden custom stops are left out", () => {
  const titles = buildJourney({ defaults, customStamps: customs, plan: source }).map((s) => s.title);
  assert.ok(!titles.includes("Sunset Picnic"));
  assert.ok(!titles.includes("Secret Stop"));
});

test("TC4.3 stops missing from the order are added at the end, defaults first", () => {
  const plan = createPlan({ name: "Partial", stopOrder: ["custom:c3"], now: NOW });
  const titles = buildJourney({ defaults, customStamps: customs, plan }).map((s) => s.title);
  assert.deepEqual(titles, ["Dessert Run", "Breakfast Quest", "Flower Gathering", "Sunset Picnic", "Movie Night"]);
});

test("TC4.4 order entries for deleted stops are skipped, not shown blank", () => {
  const plan = createPlan({ name: "Stale", stopOrder: ["custom:gone", "default:No Such Stop", "default:Breakfast Quest"], now: NOW });
  const journey = buildJourney({ defaults, customStamps: [], plan });
  assert.equal(journey[0].title, "Breakfast Quest");
  assert.equal(journey.length, 3);
});

test("TC4.5 with no order, defaults come first, then custom, without duplicates", () => {
  const dup = custom("c9", "Breakfast Quest", "9:00 AM");
  const titles = buildJourney({ defaults, customStamps: [dup, customs[0]], plan: legacy }).map((s) => s.title);
  assert.deepEqual(titles, ["Breakfast Quest", "Flower Gathering", "Sunset Picnic", "Movie Night"]);
});

test("TC4.6 a plan with everything disabled gives an empty journey", () => {
  const plan = createPlan({
    name: "Empty",
    disabledDefaults: defaults.map((d) => d.title),
    now: NOW,
  });
  assert.equal(buildJourney({ defaults, customStamps: [], plan }).length, 0);
});

test("TC4.7 a plan can leave out a custom stop without hiding it from other plans", () => {
  const plan = createPlan({ name: "No movie", excludedStops: ["custom:c1"], now: NOW });
  const titles = buildJourney({ defaults, customStamps: customs, plan }).map((s) => s.title);
  assert.ok(!titles.includes("Movie Night"));
  assert.ok(titles.includes("Dessert Run"));
  const copy = duplicatePlan(plan, { now: NOW });
  assert.deepEqual(copy.excludedStops, ["custom:c1"]);
  assert.ok(buildJourney({ defaults, customStamps: customs, plan: source }).some((s) => s.title === "Movie Night"));
});

// --- 5. Moving today's single journey over --------------------------------------
test("TC5.1 the current settings become one plan that looks the same", () => {
  const plan = planFromLegacySettings(
    { stampOrder: ["custom:c1", "default:Breakfast Quest"], disabledDefaultStamps: ["Sunset Picnic"] },
    NOW,
  );
  assert.equal(plan.id, LEGACY_PLAN_ID);
  assert.equal(plan.name, "Original plan");
  assert.deepEqual(plan.stopOrder, ["custom:c1", "default:Breakfast Quest"]);
  assert.deepEqual(plan.disabledDefaults, ["Sunset Picnic"]);
});

test("TC5.2 missing settings still give a usable plan", () => {
  const plan = planFromLegacySettings({}, NOW);
  assert.deepEqual(plan.stopOrder, []);
  assert.deepEqual(plan.disabledDefaults, []);
});

// --- 6. Choosing which plan is live ----------------------------------------------
test("TC6.1 the chosen plan is live", () => {
  const plans = [legacy, source];
  assert.equal(pickActivePlan(plans, source.id)?.id, source.id);
});

test("TC6.2 an archived or unknown choice falls back to the newest open plan", () => {
  const older = createPlan({ name: "Older", now: NOW - 5000 });
  const newer = createPlan({ name: "Newer", now: NOW + 5000 });
  const archived = archivePlan(createPlan({ name: "Done", now: NOW + 9000 }), NOW + 9000);
  assert.equal(pickActivePlan([older, newer, archived], archived.id)?.id, newer.id);
  assert.equal(pickActivePlan([older, newer], "missing")?.id, newer.id);
});

test("TC6.3 with no plans at all, nothing is live", () => {
  assert.equal(pickActivePlan([], null), null);
});

// --- 7. Keeping the list tidy -------------------------------------------------------
test("TC7.1 renaming trims and refuses blank names, and bumps updatedAt", () => {
  const renamed = renamePlan(source, "  Birthday redo ", NOW + 1);
  assert.equal(renamed.name, "Birthday redo");
  assert.equal(renamed.updatedAt, NOW + 1);
  assert.throws(() => renamePlan(source, "  ", NOW + 1));
});

test("TC7.2 archiving keeps the plan (and its history) but marks it done", () => {
  const archived = archivePlan(source, NOW + 2);
  assert.equal(archived.archived, true);
  assert.equal(archived.id, source.id);
  assert.equal(source.archived, false);
});

test("TC7.3 the list shows dated plans by date, then undated, archived last", () => {
  const feb = createPlan({ name: "Feb", date: "2027-02-14", now: NOW });
  const aug = createPlan({ name: "Aug", date: "2027-08-30", now: NOW });
  const undated = createPlan({ name: "Someday", now: NOW });
  const old = archivePlan(createPlan({ name: "Old", date: "2026-01-01", now: NOW }), NOW);
  assert.deepEqual(sortPlans([old, undated, aug, feb]).map((p) => p.name), ["Feb", "Aug", "Someday", "Old"]);
});

console.log(`datePlans.check.ts: all ${passed} test cases passed`);
