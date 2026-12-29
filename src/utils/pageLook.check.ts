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
import { pageLook, readLook, rememberLook } from "./pageLook.ts";

const ME = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const signedIn = { userId: ME, checked: true, linked: false, remembered: null, gaveUp: false } as const;

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

const cases: Array<[string, () => void]> = [
  ["a visitor gets the standard look straight away", () =>
    assert.equal(pageLook({ ...signedIn, userId: null, checked: false }), "standard")],
  ["an account with no partner gets the standard look", () => assert.equal(pageLook(signedIn), "standard")],
  ["a linked couple keeps theirs", () => assert.equal(pageLook({ ...signedIn, linked: true }), "couple")],
  ["not known yet: neither", () => assert.equal(pageLook({ ...signedIn, checked: false }), null)],
  ["not known yet, but linked last time on this device: theirs", () =>
    assert.equal(pageLook({ ...signedIn, checked: false, remembered: "couple" }), "couple")],
  ["what the database says beats what the device remembers", () => {
    assert.equal(pageLook({ ...signedIn, remembered: "couple" }), "standard");
    assert.equal(pageLook({ ...signedIn, linked: true, remembered: "standard" }), "couple");
  }],
  ["it can't be read at all: the remembered one, or the standard one", () => {
    assert.equal(pageLook({ ...signedIn, checked: false, gaveUp: true }), "standard");
    assert.equal(pageLook({ ...signedIn, checked: false, gaveUp: true, remembered: "couple" }), "couple");
  }],
  ["remembered for one account, never for another", () => {
    const store = memory();
    rememberLook(store, ME, "couple");
    assert.equal(readLook(store, ME), "couple");
    assert.equal(readLook(store, OTHER), null);
    assert.equal(store.data.size, 1);
  }],
  ["blocked, empty or odd storage never throws", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    rememberLook(broken, ME, "couple");
    rememberLook(null, ME, "couple");
    assert.equal(readLook(broken, ME), null);
    assert.equal(readLook(null, ME), null);
    assert.equal(readLook({ getItem: () => "something else" }, ME), null);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
