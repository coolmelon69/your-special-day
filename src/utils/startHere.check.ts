/**
 * Test cases for the "Start here" card on the home page. Written BEFORE it.
 *
 *   node src/utils/startHere.check.ts
 *
 * A brand-new account sees three steps. Each goes once it's done, and the card
 * goes when all are done or it's dismissed. Nothing shows until everything it
 * depends on is known, so it never flashes at a couple who is set up.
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

const NEW = { runsTheDate: true, stopsKnown: true, ownStops: false, linked: false, wordsKnown: true, personalised: false, dismissed: false };
const ids = (over: object = {}) => mod!.startSteps({ ...NEW, ...over }).map((step) => step.id);

test("a brand-new account sees all three, in order", () => assert.deepEqual(ids(), ["stops", "partner", "words"]));
test("each step goes once it's done", () => {
  assert.deepEqual(ids({ ownStops: true }), ["partner", "words"]);
  assert.deepEqual(ids({ linked: true }), ["stops", "words"]);
  assert.deepEqual(ids({ personalised: true }), ["stops", "partner"]);
});
test("all done: no card", () => assert.deepEqual(ids({ ownStops: true, linked: true, personalised: true }), []));
test("dismissed: no card", () => assert.deepEqual(ids({ dismissed: true }), []));
test("signed out, or a partner who joined and can't open the admin page: no card", () =>
  assert.deepEqual(ids({ runsTheDate: false }), []));
test("nothing shows while stops or words are still loading or couldn't be read", () => {
  assert.deepEqual(ids({ stopsKnown: false }), []);
  assert.deepEqual(ids({ wordsKnown: false }), []);
});
test("each step links to the screen that does it", () => {
  const links = Object.fromEntries(mod!.startSteps(NEW).map((step) => [step.id, step.to]));
  assert.deepEqual(links, { stops: "/admin#plans", partner: "/admin#partner", words: "/admin#home" });
});
test("the sign-in stop on the way to the admin page keeps the section", () => {
  assert.match(readFileSync("src/pages/AdminLoginPage.tsx", "utf8"), /from\.pathname\}\$\{from\.hash/);
});

const builtIn = [{ time: "9:00 AM", title: "Breakfast Quest" }, { time: "1:00 PM", title: "Feast Time" }];
test("the built-in example stops don't count as their own", () => {
  assert.equal(mod!.hasOwnStops(builtIn, builtIn), false);
  assert.equal(mod!.hasOwnStops([], builtIn), false);
  assert.equal(mod!.hasOwnStops([...builtIn, { time: "3:00 PM", title: "Our bench" }], builtIn), true);
});

test("dismissing is remembered per account", () => {
  const box = new Map<string, string>();
  const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
  assert.equal(mod!.isDismissed(store, "a"), false);
  mod!.dismiss(store, "a");
  assert.equal(mod!.isDismissed(store, "a"), true);
  assert.equal(mod!.isDismissed(store, "b"), false);
});
test("a browser that blocks storage doesn't break the page", () => {
  const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
  assert.equal(mod!.isDismissed(blocked, "a"), false);
  assert.doesNotThrow(() => mod!.dismiss(blocked, "a"));
  // Some browsers throw on the word localStorage itself; deviceStore() answers null there.
  assert.equal(mod!.isDismissed(null, "a"), false);
  assert.doesNotThrow(() => mod!.dismiss(null, "a"));
  assert.doesNotMatch(readFileSync("src/components/StartHereCard.tsx", "utf8"), /localStorage/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
