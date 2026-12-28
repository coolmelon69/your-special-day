/**
 * Test cases for stamps collected while signed out. Written BEFORE the fix.
 *
 *   node src/utils/guestProgress.check.ts
 *
 * The bug: a signed-out person checked in, reloaded, and was back at 0 of 6
 * with the coupon locked again. The site saved the stamps, never read them
 * back, and then wrote the empty starting list over them.
 *
 * Signed-out stamps now have their own place on the phone. They never go into
 * an account, and an account's stamps never go into them, so nobody on a
 * shared phone picks up somebody else's.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Stop = { time: string; title: string; isActive: boolean; isPast: boolean; checkedAt?: string | null; imageUrl?: string | null };
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
type Module = {
  GUEST_PROGRESS_KEY: string;
  loadGuestProgress: (store: Store | null, journey: Stop[]) => Stop[];
  saveGuestProgress: (store: Store | null, stops: Stop[]) => void;
  shouldSaveGuestProgress: (now: { signedIn: boolean; guestStopsShown: boolean }) => boolean;
};
const load = async (): Promise<Module> => (await import("./guestProgress.ts")) as unknown as Module;

const OLD_SHARED_KEY = "birthday-adventure-progress";
const phone = (start: Record<string, string> = {}) => {
  const data = new Map(Object.entries(start));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const journey = (): Stop[] => [
  { time: "9:00 AM", title: "Breakfast", isActive: true, isPast: false },
  { time: "11:00 AM", title: "Flowers", isActive: false, isPast: false },
  { time: "1:00 PM", title: "Lunch", isActive: false, isPast: false },
];
/** What a check-in does on the Stamps page. */
const checkIn = (stops: Stop[], i: number): Stop[] =>
  stops.map((s, n) =>
    n === i ? { ...s, isPast: true, isActive: false, checkedAt: "2026-12-28T10:00:00.000Z" } : n === i + 1 && stops[i].isActive ? { ...s, isActive: true } : s,
  );
const done = (stops: Stop[]) => stops.filter((s) => s.isPast).map((s) => s.title);
const active = (stops: Stop[]) => stops.filter((s) => s.isActive).map((s) => s.title);

const context = readFileSync("src/contexts/AdventureContext.tsx", "utf8");
const code = context.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");

const cases: Array<[string, () => Promise<void> | void]> = [
  ["a stamp collected signed out is still there after a reload", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 0));
    const after = m.loadGuestProgress(p, journey());
    assert.deepEqual(done(after), ["Breakfast"]);
    assert.equal(after[0].checkedAt, "2026-12-28T10:00:00.000Z");
  }],
  ["the next stop is still the active one after a reload", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 0));
    assert.deepEqual(active(m.loadGuestProgress(p, journey())), ["Flowers"]);
  }],
  ["stamps survive several reloads in a row", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(checkIn(journey(), 0), 1));
    for (let i = 0; i < 3; i++) m.saveGuestProgress(p, m.loadGuestProgress(p, journey()));
    assert.deepEqual(done(m.loadGuestProgress(p, journey())), ["Breakfast", "Flowers"]);
  }],
  ["a stop checked in out of order keeps the first one active", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 2));
    const after = m.loadGuestProgress(p, journey());
    assert.deepEqual([done(after), active(after)], [["Lunch"], ["Breakfast"]]);
  }],
  ["all stops done leaves nothing active", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, [0, 1, 2].reduce(checkIn, journey()));
    const after = m.loadGuestProgress(p, journey());
    assert.deepEqual([done(after).length, active(after).length], [3, 0]);
  }],
  ["a first visit starts from the beginning", async () => {
    const m = await load();
    assert.deepEqual(m.loadGuestProgress(phone(), journey()), journey());
  }],
  ["saved data that is broken starts from the beginning, without an error", async () => {
    const m = await load();
    for (const bad of ["", "not json", "null", "[]", "42", '{"done":7}', '{"done":{"9:00 AM-Breakfast":5}}', '{"done":null}']) {
      const after = m.loadGuestProgress(phone({ [m.GUEST_PROGRESS_KEY]: bad }), journey());
      assert.equal(after.length, 3, bad);
      assert.deepEqual(active(after).length, 1, bad);
    }
  }],
  ["a phone that blocks saving doesn't break the page", async () => {
    const m = await load();
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    m.saveGuestProgress(blocked, journey());
    assert.deepEqual(m.loadGuestProgress(blocked, journey()), journey());
    m.saveGuestProgress(null, journey());
    assert.deepEqual(m.loadGuestProgress(null, journey()), journey());
  }],
  ["new wording for a stop shows after a reload: only the stamps are saved, not the text", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 0));
    const updated = journey().map((s) => ({ ...s, description: "new words" }));
    const after = m.loadGuestProgress(p, updated) as Array<Stop & { description: string }>;
    assert.ok(after.every((s) => s.description === "new words"));
    assert.ok(!p.data.get(m.GUEST_PROGRESS_KEY)!.includes("description"));
  }],
  ["a stop that no longer exists is left out and one stop is still active", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 0));
    const after = m.loadGuestProgress(p, journey().filter((s) => s.title !== "Flowers"));
    assert.deepEqual([done(after), active(after)], [["Breakfast"], ["Lunch"]]);
  }],
  ["loading doesn't change the starting list itself", async () => {
    const m = await load();
    const p = phone();
    m.saveGuestProgress(p, checkIn(journey(), 0));
    const start = journey();
    m.loadGuestProgress(p, start);
    assert.deepEqual(start, journey());
  }],
  ["the old shared copy, which can hold an account's stamps, is never shown to a signed-out person", async () => {
    const m = await load();
    assert.notEqual(m.GUEST_PROGRESS_KEY, OLD_SHARED_KEY);
    const p = phone({ [OLD_SHARED_KEY]: JSON.stringify(checkIn(journey(), 0)) });
    assert.deepEqual(done(m.loadGuestProgress(p, journey())), []);
  }],
  ["saved only while signed out and showing the signed-out stops", async () => {
    const m = await load();
    assert.equal(m.shouldSaveGuestProgress({ signedIn: false, guestStopsShown: true }), true);
    // Before the saved stamps are read back: this is the write that wiped them.
    assert.equal(m.shouldSaveGuestProgress({ signedIn: false, guestStopsShown: false }), false);
    assert.equal(m.shouldSaveGuestProgress({ signedIn: true, guestStopsShown: true }), false);
    assert.equal(m.shouldSaveGuestProgress({ signedIn: true, guestStopsShown: false }), false);
  }],
  // The provider itself needs a browser, so these read its code.
  ["the site reads the signed-out stamps back", () => {
    assert.match(code, /setItineraryState\(loadGuestProgress\(/);
  }],
  ["it waits until it knows nobody is signed in", () => {
    assert.match(code, /if \(!authChecked\) return;[\s\S]{0,400}loadGuestProgress\(/);
  }],
  ["every save goes through the rule above", () => {
    const saves = [...code.matchAll(/saveGuestProgress\(/g)].length;
    assert.equal(saves, 1);
    assert.match(code, /shouldSaveGuestProgress\(\{ signedIn: !!user, guestStopsShown \}\)\)[\s{]*saveGuestProgress\(/);
  }],
  ["changing account stops the signed-out saving at once", () => {
    const handler = code.slice(code.indexOf("const changeUser ="), code.indexOf("setUser((previousUser)"));
    assert.match(handler, /setGuestStopsShown\(false\)/);
  }],
  ["an account's list that arrives after signing out is dropped", () => {
    // First load, live update and reload all read through refreshStops, which
    // checks whose list it is before showing it.
    assert.match(code, /if \(!live \|\| !stillSignedInAs\(userId\)\) return false;[\s\S]{0,200}showLiveStops\(userId, live\)/);
    assert.equal([...code.matchAll(/await readLiveStops\(\)/g)].length, 1);
    assert.equal([...code.matchAll(/showLiveStops\(userId, live\)/g)].length, 1);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
