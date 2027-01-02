/**
 * Test cases for "Start here", the eight setup steps on the home page.
 * Written BEFORE the change from three steps to eight.
 *
 *   node src/utils/startHere.check.ts
 *
 * Nothing shows until everything the steps depend on is known, so the card
 * never flashes at a couple who is set up.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mod = await import("./startHere.ts").catch(() => null);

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

const NEW = {
  runsTheDate: true,
  known: true,
  createdAt: "2027-06-01T00:00:00Z",
  hasProfile: true,
  ownStops: false,
  cafes: 0,
  linked: false,
  checkedIn: 0,
  couponReady: false,
  photos: 0,
  device: { dismissed: false, collapsed: false, solo: false, couponOpened: false, wrappedOpened: false },
};
const at = (over: Record<string, unknown> = {}, device: Record<string, boolean> = {}) =>
  mod!.setupSteps({ ...NEW, ...over, device: { ...NEW.device, ...device } });
const states = (...args: Parameters<typeof at>) => at(...args)!.map((step) => step.state);
const progress = (...args: Parameters<typeof at>) => mod!.setupProgress(at(...args)!);
const step = (id: string, ...args: Parameters<typeof at>) => at(...args)!.find((s) => s.id === id)!;

test("a new account sees the eight steps, in order, with the first two done", () => {
  assert.deepEqual(at()!.map((s) => s.id), ["account", "profile", "stop", "partner", "checkin", "coupon", "photo", "wrapped"]);
  assert.deepEqual(states(), ["done", "done", "next", "todo", "todo", "todo", "todo", "todo"]);
  assert.deepEqual(progress(), { done: 2, total: 8, next: 2, finished: false });
});
test("the titles are the ones in the design", () => {
  assert.deepEqual(at()!.map((s) => `${s.title} ${s.pink}`), [
    "Sign up and log in", "Set up your profile", "Add your first stop or café", "Invite your partner",
    "Check in at a stop", "Pull your unlocked coupon", "Add a photo at check-in", "See your day in Wrapped",
  ]);
});
test("a stop of their own, or a café, or a check-in does the third step", () => {
  for (const over of [{ ownStops: true }, { cafes: 1 }, { checkedIn: 1 }]) assert.equal(step("stop", over).state, "done");
});
test("staying solo skips the invite, and a skipped step counts as done", () => {
  assert.equal(step("partner", {}, { solo: true }).state, "skipped");
  assert.equal(progress({ ownStops: true, checkedIn: 1 }, { solo: true }).done, 5);
  assert.equal(progress({ ownStops: true, checkedIn: 1 }, { solo: true }).next, 5);
});
test("linking after choosing solo makes it done, not skipped", () =>
  assert.equal(step("partner", { linked: true }, { solo: true }).state, "done"));
test("an invite nobody has used yet leaves the step open", () => assert.equal(step("partner").state, "todo"));
test("the coupon words match what's true: only after a check-in is one unlocked", () => {
  assert.match(step("coupon", { checkedIn: 1, couponReady: true }).body, /^Your first check-in unlocked a coupon\. Open it to see what you got\.$/);
  assert.doesNotMatch(step("coupon").body, /unlocked a coupon/);
  assert.match(step("coupon").body, /^Stamps unlock coupons\./);
});
test("opening a coupon, and opening Wrapped, finish their steps", () => {
  assert.equal(step("coupon", { checkedIn: 1 }, { couponOpened: true }).state, "done");
  assert.equal(step("wrapped", { checkedIn: 1 }, { wrappedOpened: true }).state, "done");
});
test("the photo is optional: without one it can still be finished, at 7 of 8", () => {
  const all = [{ ownStops: true, linked: true, checkedIn: 1 }, { couponOpened: true, wrappedOpened: true }] as const;
  assert.deepEqual(progress(...all), { done: 7, total: 8, next: 6, finished: true });
  assert.deepEqual(progress({ ...all[0], photos: 1 }, all[1]), { done: 8, total: 8, next: null, finished: true });
  assert.equal(step("photo").optional, true);
  assert.equal(at()!.filter((s) => s.optional).length, 1);
});
test("each step leads to the screen that does it", () => {
  const to = Object.fromEntries(at()!.filter((s) => s.action).map((s) => [s.id, `${s.action!.label} ${s.action!.to}`]));
  assert.deepEqual(to, {
    stop: "Add a stop /admin#plans",
    partner: "Invite /partner?do=invite",
    checkin: "Check in /stamps",
    coupon: "Pull coupon /coupons",
    photo: "Add photo /stamps",
    wrapped: "Open Wrapped /wrapped",
  });
});

test("no card: dismissed, signed out or the partner who joined, or while anything is unknown", () => {
  assert.equal(at({}, { dismissed: true }), null);
  assert.equal(at({ runsTheDate: false }), null);
  assert.equal(at({ known: false }), null);
});
test("couples from before this who have their own stops and a partner never see it", () => {
  const before = { createdAt: "2026-12-01T00:00:00Z" };
  assert.equal(at({ ...before, ownStops: true, linked: true }), null);
  assert.ok(at({ ...before, ownStops: true }));
  assert.ok(at({ ...before, linked: true }));
  assert.ok(at({ ownStops: true, linked: true }), "a new account keeps the card until it's finished");
  assert.equal(at({ createdAt: undefined, ownStops: true, linked: true }), null, "an unreadable date counts as before");
});

const builtIn = [{ time: "9:00 AM", title: "Breakfast Quest" }, { time: "1:00 PM", title: "Feast Time" }];
test("the built-in example stops don't count as their own", () => {
  assert.equal(mod!.hasOwnStops(builtIn, builtIn), false);
  assert.equal(mod!.hasOwnStops([], builtIn), false);
  assert.equal(mod!.hasOwnStops([...builtIn, { time: "3:00 PM", title: "Our bench" }], builtIn), true);
});

const phone = () => {
  const box = new Map<string, string>();
  return { box, getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
};
test("what's done on this phone is remembered per account", () => {
  const store = phone();
  assert.deepEqual(mod!.readDevice(store, "a"), NEW.device);
  for (const mark of ["solo", "couponOpened", "collapsed"] as const) mod!.markDevice(store, "a", { [mark]: true });
  assert.deepEqual(mod!.readDevice(store, "a"), { ...NEW.device, solo: true, couponOpened: true, collapsed: true });
  mod!.markDevice(store, "a", { collapsed: false });
  assert.equal(mod!.readDevice(store, "a").collapsed, false);
  assert.equal(mod!.readDevice(store, "a").solo, true);
  assert.deepEqual(mod!.readDevice(store, "b"), NEW.device);
});
test("whoever dismissed the old card doesn't get this one", () => {
  const store = phone();
  store.setItem("start-here-dismissed:a", "1");
  assert.equal(mod!.readDevice(store, "a").dismissed, true);
});
test("blocked or broken storage doesn't break the page", () => {
  const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
  assert.deepEqual(mod!.readDevice(blocked, "a"), NEW.device);
  assert.doesNotThrow(() => mod!.markDevice(blocked, "a", { solo: true }));
  assert.deepEqual(mod!.readDevice(null, "a"), NEW.device);
  assert.doesNotThrow(() => mod!.markDevice(null, "a", { solo: true }));
  const junk = phone();
  junk.setItem("start-here:a", "[1,");
  assert.deepEqual(mod!.readDevice(junk, "a"), NEW.device);
});

test("the sign-in stop on the way to the admin page keeps the section", () => {
  assert.match(readFileSync("src/pages/AdminLoginPage.tsx", "utf8"), /from\.pathname\}\$\{from\.hash/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
