/**
 * Test cases for which built-in picture and wording a person sees on the home
 * and café pages. Written BEFORE the change.
 *
 *   node src/utils/pageLook.check.ts
 *
 * Linked couples keep the parts they have always had. Visitors, and accounts
 * with no partner, get the ones written for anyone. Until it's known which,
 * neither shows.
 */
import assert from "node:assert/strict";
import { pageLook, rememberLinked, wasLinked } from "./pageLook.ts";

const ME = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const signedIn = { userId: ME, checked: true, linked: false, remembered: false } as const;

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
};

const cases: Array<[string, () => void]> = [
  ["a visitor gets the standard look straight away", () =>
    assert.equal(pageLook({ ...signedIn, userId: null, checked: false }), "standard")],
  ["an account with no partner gets the standard look", () => assert.equal(pageLook(signedIn), "standard")],
  ["a linked couple keeps theirs", () => assert.equal(pageLook({ ...signedIn, linked: true }), "couple")],
  ["not known yet: neither", () => assert.equal(pageLook({ ...signedIn, checked: false }), null)],
  ["not known yet, but linked last time on this device: theirs", () =>
    assert.equal(pageLook({ ...signedIn, checked: false, remembered: true }), "couple")],
  ["what the database says beats what the device remembers", () => {
    assert.equal(pageLook({ ...signedIn, remembered: true }), "standard");
    assert.equal(pageLook({ ...signedIn, linked: true, remembered: false }), "couple");
  }],
  ["remembered for one account, never for another", () => {
    const store = memory();
    rememberLinked(store, ME, true);
    assert.equal(wasLinked(store, ME), true);
    assert.equal(wasLinked(store, OTHER), false);
    assert.equal(store.data.size, 1);
    rememberLinked(store, ME, false);
    assert.equal(wasLinked(store, ME), false);
    assert.equal(store.data.size, 0);
  }],
  ["blocked, empty or odd storage never throws", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    rememberLinked(broken, ME, true);
    rememberLinked(broken, ME, false);
    rememberLinked(null, ME, true);
    assert.equal(wasLinked(broken, ME), false);
    assert.equal(wasLinked(null, ME), false);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
