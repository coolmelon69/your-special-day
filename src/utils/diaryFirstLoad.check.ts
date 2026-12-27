/**
 * Test cases for "the diary shows no entries on first load". Written BEFORE
 * the fix, so this file fails until the modules it imports exist.
 *
 *   node src/utils/diaryFirstLoad.check.ts
 *
 * The nav reads the diary on every page, so it was read before sign-in, and
 * "nobody is signed in" was kept as "there are no entries". A failed read was
 * kept the same way. And because the kept answer didn't say whose it was, the
 * next person to sign in on the same tab saw the last person's diary.
 */
import assert from "node:assert/strict";
import { createSignedInStore } from "./signedInUser.ts";
import { diaryStatus } from "./diaryStatus.ts";

let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${label}`);
    console.error(error);
    process.exitCode = 1;
  }
};

const fakeAuth = () => {
  let say: (user: { id: string } | null) => void = () => {};
  let listeners = 0;
  const store = createSignedInStore((cb) => {
    listeners++;
    say = cb;
  });
  return { store, say: (id: string | null) => say(id ? { id } : null), listeners: () => listeners };
};

test("before Supabase answers, nobody knows who is signed in", () => {
  const { store } = fakeAuth();
  assert.deepEqual(store.get(), { known: false, id: null });
});

test("signed out is an answer, and different from not knowing", () => {
  const a = fakeAuth();
  a.store.subscribe(() => {});
  a.say(null);
  assert.deepEqual(a.store.get(), { known: true, id: null });
});

test("signing in later, and changing account, both reach every reader", () => {
  const a = fakeAuth();
  let one = 0;
  let two = 0;
  a.store.subscribe(() => one++);
  a.store.subscribe(() => two++);
  a.say(null);
  a.say("aina");
  a.say("zara");
  assert.equal(a.store.get().id, "zara");
  assert.deepEqual([one, two, a.listeners()], [3, 3, 1]);
});

test("the hourly token renewal is not news", () => {
  const a = fakeAuth();
  let calls = 0;
  a.store.subscribe(() => calls++);
  a.say("aina");
  const before = a.store.get();
  a.say("aina");
  assert.equal(calls, 1);
  assert.equal(a.store.get(), before);
});

test("a reader that left is not called", () => {
  const a = fakeAuth();
  let calls = 0;
  const leave = a.store.subscribe(() => calls++);
  leave();
  a.say("aina");
  assert.equal(calls, 0);
});

const read = { known: true, signedIn: true, count: 0, pending: false, paused: false, failed: false };

test("empty needs a finished, successful read for a signed-in account", () => {
  assert.equal(diaryStatus(read), "empty");
  assert.equal(diaryStatus({ ...read, known: false, signedIn: false }), "loading");
  assert.equal(diaryStatus({ ...read, signedIn: false, pending: true }), "signed-out");
  assert.equal(diaryStatus({ ...read, pending: true }), "loading");
  assert.equal(diaryStatus({ ...read, failed: true }), "error");
});

test("a first read stuck with no connection says so instead of loading forever", () => {
  assert.equal(diaryStatus({ ...read, pending: true, paused: true }), "error");
});

test("entries already on screen stay through a failed or paused refresh", () => {
  assert.equal(diaryStatus({ ...read, count: 2, failed: true }), "entries");
  assert.equal(diaryStatus({ ...read, count: 2, paused: true }), "entries");
});

console.log(`${passed} diary first-load checks passed`);
