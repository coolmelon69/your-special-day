/**
 * Critical #12: renaming or retiming a stop must not lose its progress.
 * Written BEFORE the fix.
 *
 *   node src/utils/stopKey.check.ts
 *
 * Every stop's stamps_progress row, photos, XP override and coin reasons
 * (stamp:<key>, photo:<key>, the drop's checkpoint) are keyed by
 * `${time}-${title}`. Editing a custom stop's time or title used to change
 * that key, so the stop looked uncollected, its photos vanished from it, and
 * its coins could be claimed a second time under the new key.
 *
 * The fix gives a custom stop a frozen key (`stampKey`) the first time its
 * time or title changes: the key it had before, kept for life. Every key
 * helper reads that frozen key first. Stops never renamed keep the old key,
 * so nothing changes for progress that already exists.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stopBaseKey, frozenKeyForEdit, keyForNewStamp } from "./stopKey.ts";
import { planProgressKey, buildJourney, LEGACY_PLAN_ID, type JourneyStop } from "./datePlans.ts";
import { stampKeyOf, stampXpOf, DEFAULT_TRAINER_CONFIG } from "./trainerCard.ts";
import { stampReason, photoReason } from "./coinRewardKeys.ts";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const dinner = { time: "7:00 PM", title: "Dinner" };

// --- the base key -------------------------------------------------------------

test("a stop never renamed keeps the old time-title key", () => {
  assert.equal(stopBaseKey(dinner), "7:00 PM-Dinner");
  assert.equal(stopBaseKey({ ...dinner, stampKey: undefined }), "7:00 PM-Dinner");
  assert.equal(stopBaseKey({ ...dinner, stampKey: "" }), "7:00 PM-Dinner");
});

test("a renamed stop is known by its frozen key, not its new name", () => {
  const renamed = { time: "8:00 PM", title: "Late dinner", stampKey: "7:00 PM-Dinner" };
  assert.equal(stopBaseKey(renamed), "7:00 PM-Dinner");
});

// --- editing a stop -----------------------------------------------------------

test("the first rename freezes the key the stop had before", () => {
  assert.equal(frozenKeyForEdit(dinner, { time: "7:00 PM", title: "Fancy dinner" }), "7:00 PM-Dinner");
});

test("the first retime freezes the key too", () => {
  assert.equal(frozenKeyForEdit(dinner, { time: "7:30 PM", title: "Dinner" }), "7:00 PM-Dinner");
});

test("an edit that keeps time and title needs no frozen key", () => {
  assert.equal(frozenKeyForEdit(dinner, { time: "7:00 PM", title: "Dinner" }), undefined);
});

test("a second rename keeps the first frozen key", () => {
  const once = { time: "7:00 PM", title: "Fancy dinner", stampKey: "7:00 PM-Dinner" };
  assert.equal(frozenKeyForEdit(once, { time: "9:00 PM", title: "Supper" }), "7:00 PM-Dinner");
  // Even renaming it back keeps the same identity.
  assert.equal(frozenKeyForEdit(once, dinner), "7:00 PM-Dinner");
});

// --- every key the app pays and files by stays put ------------------------------

test("progress, photo and coin keys survive a rename on the original plan", () => {
  const before = planProgressKey({ id: LEGACY_PLAN_ID }, dinner);
  const after = planProgressKey(
    { id: LEGACY_PLAN_ID },
    { time: "8:00 PM", title: "Late dinner", stampKey: frozenKeyForEdit(dinner, { time: "8:00 PM", title: "Late dinner" }) },
  );
  assert.equal(after, before);
  assert.equal(stampReason(after), stampReason(before), "no second stamp bounty");
  assert.equal(photoReason(after), photoReason(before), "no second photo bounty");
});

test("progress keys survive a rename on a saved plan too", () => {
  const plan = { id: "plan_abc" };
  const renamed = { time: "8:00 PM", title: "Late dinner", stampKey: "7:00 PM-Dinner" };
  assert.equal(planProgressKey(plan, renamed), planProgressKey(plan, dinner));
  assert.equal(planProgressKey(plan, renamed), "plan_abc:7:00 PM-Dinner");
});

test("the XP override follows the frozen key", () => {
  const config = { ...DEFAULT_TRAINER_CONFIG, stampXp: { "7:00 PM-Dinner": 9 } };
  const renamed = { time: "8:00 PM", title: "Late dinner", stampKey: "7:00 PM-Dinner" };
  assert.equal(stampKeyOf(renamed), "7:00 PM-Dinner");
  assert.equal(stampXpOf(renamed, config), 9);
  assert.equal(stampKeyOf(dinner), "7:00 PM-Dinner", "unrenamed stops are unchanged");
});

test("the journey carries a custom stop's frozen key through to its checkpoint", () => {
  const journey = buildJourney<JourneyStop>({
    defaults: [],
    customStamps: [
      {
        id: "stamp-1",
        time: "8:00 PM",
        title: "Late dinner",
        description: "",
        sprite: "pikachu",
        isPast: true,
        stampKey: "7:00 PM-Dinner",
      },
    ],
    plan: { stopOrder: ["custom:stamp-1"], disabledDefaults: [] },
  });
  assert.equal(journey.length, 1);
  assert.equal(journey[0].title, "Late dinner", "the stop shows its new name");
  assert.equal(planProgressKey({ id: LEGACY_PLAN_ID }, journey[0]), "7:00 PM-Dinner");
});

test("with no saved order the journey still carries the frozen key", () => {
  const journey = buildJourney<JourneyStop>({
    defaults: [],
    customStamps: [
      { id: "s", time: "8:00 PM", title: "Late dinner", description: "", sprite: "x", isPast: false, stampKey: "7:00 PM-Dinner" },
    ],
    plan: null,
  });
  assert.equal(stopBaseKey(journey[0]), "7:00 PM-Dinner");
});

// --- a new stop can't inherit a renamed stop's history ---------------------------

test("a new stop named like a renamed stop's old name gets its own key", () => {
  const existing = [{ time: "8:00 PM", title: "Late dinner", stampKey: "7:00 PM-Dinner" }];
  const key = keyForNewStamp(dinner, existing);
  assert.ok(key, "needs its own key, or it would show the renamed stop's stamp and photos");
  assert.notEqual(key, "7:00 PM-Dinner");
  assert.ok(key!.startsWith("7:00 PM-Dinner"), "still reads as this stop's time and title");
});

test("a new stop with a fresh name needs no key", () => {
  assert.equal(keyForNewStamp({ time: "9:00 PM", title: "Dessert" }, [dinner]), undefined);
});

// --- the wiring: the key is saved, loaded and never dropped ----------------------

const sync = readFileSync("src/utils/supabaseSync.ts", "utf8");
const types = readFileSync("src/types/admin.ts", "utf8");
const manager = readFileSync("src/components/admin/StampsManager.tsx", "utf8");
const datePlans = readFileSync("src/utils/datePlans.ts", "utf8");
const migration = readFileSync("sql/2026-12-19-custom-stamp-key.sql", "utf8");

test("CustomStamp carries the frozen key", () => {
  assert.match(types, /stampKey\?: string/);
});

test("custom_stamps gets a nullable stamp_key column, touching no rows", () => {
  assert.match(migration, /alter table public\.custom_stamps\s+add column if not exists stamp_key text;/);
  assert.doesNotMatch(migration, /\bupdate\b|\bdelete\b|\bdrop\b/i);
});

test("the key round-trips through Supabase", () => {
  assert.match(sync, /stamp_key: stamp\.stampKey/, "written on sync");
  assert.equal((sync.match(/stampKey: record\.stamp_key \?\? undefined/g) ?? []).length, 2, "read by both loaders");
});

test("the stamps manager freezes the key on edit and checks the column first", () => {
  assert.match(manager, /frozenKeyForEdit\(editingStamp/);
  assert.match(manager, /keyForNewStamp\(/);
  assert.match(manager, /customStampKeyColumnReady\(/);
});

test("the progress key reads the frozen key, not time-title", () => {
  assert.match(datePlans, /const base = stopBaseKey\(stop\)/);
});

console.log(`\n${passed} passed`);
