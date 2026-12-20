/**
 * Test cases for day-of reminders. Written BEFORE the feature.
 *
 *   node src/utils/dayReminders.check.ts
 *
 * On the live plan's date, the app nudges you when the next stop is coming
 * up (a few minutes before its time) or when you get close to it. These cases
 * pin down the pure rules: reading a stop's time, knowing it's date day,
 * finding the next stop, and deciding which reminders are due right now
 * without repeating one or flooding you after opening the app late.
 *
 * `dayReminders.ts` does not exist yet, so this file fails until it is built.
 * Like datePlans.ts, the module must stay client-free so it runs under plain
 * `node`. Times are the device's local time, so every Date here is built from
 * local parts and the cases pass in any time zone.
 *
 * See docs/day-of-reminders.md for the plan.
 */
import assert from "node:assert/strict";
import {
  parseStopTime,
  isPlanDay,
  stopStartsAt,
  nextStop,
  dueReminders,
  reminderKey,
  reminderText,
  type ReminderStop,
} from "./dayReminders.ts";
import { createPlan, archivePlan, planProgressKey, type DatePlan } from "./datePlans.ts";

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

// Local time on 14 Feb 2027.
const at = (h: number, m = 0, day = 14) => new Date(2027, 1, day, h, m, 0);

// A cafe in KL and a spot about 150 m north of it.
const CAFE = { latitude: 3.1478, longitude: 101.7099, radius: 100 };
const NEAR_CAFE = { latitude: 3.14915, longitude: 101.7099 }; // ~150 m
const FAR_AWAY = { latitude: 3.2, longitude: 101.7099 }; // ~5.8 km

const stop = (title: string, time: string, extra: Partial<ReminderStop> = {}): ReminderStop => ({
  time,
  title,
  isActive: false,
  isPast: false,
  ...extra,
});

const plan: DatePlan = createPlan({ name: "Valentine's", date: "2027-02-14", now: 0 });

const journey: ReminderStop[] = [
  stop("Breakfast Quest", "9:00 AM", { isPast: true }),
  stop("Flower Gathering", "11:00 AM", { isActive: true, location: CAFE }),
  stop("Sunset Picnic", "6:00 PM"),
];

// --- 1. Reading a stop's time -------------------------------------------------
test("TC1.1 12-hour times with AM/PM become minutes after midnight", () => {
  assert.equal(parseStopTime("9:00 AM"), 9 * 60);
  assert.equal(parseStopTime("3:30 PM"), 15 * 60 + 30);
  assert.equal(parseStopTime("12:00 PM"), 12 * 60);
  assert.equal(parseStopTime("12:15 AM"), 15);
});

test("TC1.2 loose spellings an admin might type still work", () => {
  assert.equal(parseStopTime("9am"), 9 * 60);
  assert.equal(parseStopTime(" 6:00pm "), 18 * 60);
  assert.equal(parseStopTime("6 PM"), 18 * 60);
  assert.equal(parseStopTime("21:00"), 21 * 60);
  assert.equal(parseStopTime("07:45"), 7 * 60 + 45);
});

test("TC1.3 anything that isn't a time gives null, not a guess", () => {
  assert.equal(parseStopTime(""), null);
  assert.equal(parseStopTime("Lunch"), null);
  assert.equal(parseStopTime("25:00"), null);
  assert.equal(parseStopTime("9:75 AM"), null);
  assert.equal(parseStopTime("13:00 PM"), null);
});

// --- 2. Is it date day? -------------------------------------------------------
test("TC2.1 it's date day when the plan's date is today on this device", () => {
  assert.equal(isPlanDay(plan, at(8)), true);
  assert.equal(isPlanDay(plan, at(23, 59)), true);
});

test("TC2.2 the day before and after are not date day", () => {
  assert.equal(isPlanDay(plan, at(23, 59, 13)), false);
  assert.equal(isPlanDay(plan, at(0, 0, 15)), false);
});

test("TC2.3 a plan with no date, an archived plan, or no plan never reminds", () => {
  assert.equal(isPlanDay(createPlan({ name: "Someday", now: 0 }), at(9)), false);
  assert.equal(isPlanDay(archivePlan(plan, 0), at(9)), false);
  assert.equal(isPlanDay(null, at(9)), false);
});

test("TC2.4 a stop starts at its time on the plan's date", () => {
  assert.equal(stopStartsAt(plan, stop("x", "3:30 PM"))?.getTime(), at(15, 30).getTime());
  assert.equal(stopStartsAt(plan, stop("x", "whenever")), null);
  assert.equal(stopStartsAt(createPlan({ name: "Undated", now: 0 }), stop("x", "9:00 AM")), null);
});

// --- 3. Which stop is next ----------------------------------------------------
test("TC3.1 the next stop is the active one that isn't done", () => {
  assert.equal(nextStop(journey)?.title, "Flower Gathering");
});

test("TC3.2 with no active stop, it's the first one not done", () => {
  const noActive = journey.map((s) => ({ ...s, isActive: false }));
  assert.equal(nextStop(noActive)?.title, "Flower Gathering");
});

test("TC3.3 when every stop is done there is no next stop", () => {
  assert.equal(nextStop(journey.map((s) => ({ ...s, isPast: true, isActive: false }))), null);
  assert.equal(nextStop([]), null);
});

// --- 4. Time reminders --------------------------------------------------------
const due = (now: Date, extra: Partial<Parameters<typeof dueReminders>[0]> = {}) =>
  dueReminders({ plan, journey, now, sent: new Set(), ...extra });

test("TC4.1 nothing is due well before the next stop", () => {
  assert.deepEqual(due(at(10, 0)), []);
});

test("TC4.2 a 'soon' reminder is due 10 minutes before the next stop", () => {
  const list = due(at(10, 50));
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, "soon");
  assert.equal(list[0].stopTitle, "Flower Gathering");
  assert.equal(list[0].minutesUntil, 10);
});

test("TC4.3 the lead time can be changed", () => {
  assert.deepEqual(due(at(10, 50), { leadMinutes: 5 }), []);
  assert.equal(due(at(10, 55), { leadMinutes: 5 })[0]?.kind, "soon");
});

test("TC4.4 opening the app a little late still reminds, once", () => {
  const list = due(at(11, 20));
  assert.equal(list[0]?.kind, "soon");
  assert.equal(list[0]?.minutesUntil, -20);
});

test("TC4.5 opening the app long after the stop's time doesn't nag", () => {
  assert.deepEqual(due(at(11, 31)), []);
});

test("TC4.6 only the next stop reminds, not later ones", () => {
  const list = due(at(17, 55));
  assert.ok(!list.some((r) => r.stopTitle === "Sunset Picnic"));
});

test("TC4.7 once the next stop is done, the one after it takes over", () => {
  const moved = journey.map((s) =>
    s.title === "Flower Gathering" ? { ...s, isPast: true, isActive: false } : s.title === "Sunset Picnic" ? { ...s, isActive: true } : s,
  );
  const list = dueReminders({ plan, journey: moved, now: at(17, 52), sent: new Set() });
  assert.equal(list[0]?.stopTitle, "Sunset Picnic");
});

test("TC4.8 a stop whose time can't be read gets no time reminder", () => {
  const odd = [stop("Surprise", "after lunch", { isActive: true })];
  assert.deepEqual(dueReminders({ plan, journey: odd, now: at(13), sent: new Set() }), []);
});

test("TC4.9 nothing is due on any other day, even at the same clock time", () => {
  assert.deepEqual(due(at(10, 50, 13)), []);
  assert.deepEqual(due(at(10, 50, 15)), []);
});

// --- 5. Close-by reminders ----------------------------------------------------
test("TC5.1 a 'near' reminder is due within 200 m of the next stop", () => {
  const list = due(at(10, 0), { position: NEAR_CAFE });
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, "near");
  assert.ok(list[0].metersAway !== undefined && list[0].metersAway > 100 && list[0].metersAway < 200);
});

test("TC5.2 nothing is due when far away, or with no location", () => {
  assert.deepEqual(due(at(10, 0), { position: FAR_AWAY }), []);
  assert.deepEqual(due(at(10, 0), { position: null }), []);
});

test("TC5.3 a stop with no location never gives a 'near' reminder", () => {
  const noLoc = [stop("Movie Night", "8:00 PM", { isActive: true })];
  assert.deepEqual(dueReminders({ plan, journey: noLoc, now: at(12), position: NEAR_CAFE, sent: new Set() }), []);
});

test("TC5.4 a stop's own radius wins when it's bigger than the near distance", () => {
  const wide = [stop("Park", "4:00 PM", { isActive: true, location: { ...CAFE, radius: 500 } })];
  const far = { latitude: 3.1478 + 0.004, longitude: 101.7099 }; // ~445 m
  assert.equal(dueReminders({ plan, journey: wide, now: at(12), position: far, sent: new Set() })[0]?.kind, "near");
});

test("TC5.5 'near' only counts on date day", () => {
  assert.deepEqual(due(at(10, 0, 13), { position: NEAR_CAFE }), []);
});

test("TC5.6 'soon' and 'near' can both be due at once", () => {
  const kinds = due(at(10, 52), { position: NEAR_CAFE }).map((r) => r.kind).sort();
  assert.deepEqual(kinds, ["near", "soon"]);
});

// --- 6. Never twice -----------------------------------------------------------
test("TC6.1 a reminder already shown is not due again", () => {
  const key = reminderKey(plan, journey[1], "soon");
  assert.deepEqual(due(at(10, 55), { sent: new Set([key]) }), []);
});

test("TC6.2 showing 'soon' doesn't stop 'near' for the same stop", () => {
  const sent = new Set([reminderKey(plan, journey[1], "soon")]);
  assert.equal(due(at(10, 55), { sent, position: NEAR_CAFE })[0]?.kind, "near");
});

test("TC6.3 the same stop in a reused plan reminds again", () => {
  const other = createPlan({ name: "Valentine's 2028", date: "2027-02-14", now: 0 });
  const sent = new Set([reminderKey(plan, journey[1], "soon")]);
  assert.equal(dueReminders({ plan: other, journey, now: at(10, 55), sent })[0]?.kind, "soon");
});

test("TC6.4 the reminder key builds on the plan's progress key", () => {
  assert.equal(reminderKey(plan, journey[1], "near"), `${planProgressKey(plan, journey[1])}|near`);
});

// --- 7. What the reminder says ------------------------------------------------
test("TC7.1 'soon' names the stop and how long until it", () => {
  const [r] = due(at(10, 50));
  assert.equal(reminderText(r), "Flower Gathering starts in 10 minutes");
});

test("TC7.2 'soon' at or after the time says it's time now", () => {
  assert.equal(reminderText(due(at(11, 0))[0]), "Time for Flower Gathering");
  assert.equal(reminderText(due(at(11, 10))[0]), "Time for Flower Gathering");
});

test("TC7.3 one minute reads as 'minute', not 'minutes'", () => {
  assert.equal(reminderText(due(at(10, 59))[0]), "Flower Gathering starts in 1 minute");
});

test("TC7.4 'near' says you're close to the stop", () => {
  const [r] = due(at(10, 0), { position: NEAR_CAFE });
  assert.equal(reminderText(r), "You're close to Flower Gathering");
});

test("TC7.5 a secret stop isn't named before it's collected", () => {
  const secret = [stop("Proposal Spot", "7:00 PM", { isActive: true, is_secret: true, location: CAFE })];
  const list = dueReminders({ plan, journey: secret, now: at(18, 50), position: NEAR_CAFE, sent: new Set() });
  assert.deepEqual(list.map(reminderText).sort(), ["Mystery Stop starts in 10 minutes", "You're close to Mystery Stop"]);
  // The once-only key still uses the real stop, so naming it later doesn't repeat it.
  assert.equal(list[0].key, reminderKey(plan, secret[0], list[0].kind));
});

console.log(`dayReminders.check.ts: all ${passed} test cases passed`);
