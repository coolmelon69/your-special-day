/**
 * Tests for the "delete my account" steps in the browser. Written BEFORE
 * accountDeletion.ts.
 *
 *   node src/utils/accountDeletion.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clearThisDevice, deleteMyAccount, DELETE_MESSAGES, DEVICE_DATABASES, type AccountDeletionDeps } from "./accountDeletion.ts";

const fake = (over: Partial<AccountDeletionDeps> = {}) => {
  const log: string[] = [];
  const deps: AccountDeletionDeps = {
    signInAgain: async (email, password) => { log.push("sign-in"); return password === "right" && email === "ana@example.test" ? "ana" : null; },
    callServer: async () => { log.push("server"); return { ok: true }; },
    clearDevice: async () => { log.push("clear"); },
    ...over,
  };
  return { deps, log };
};
const ask = { userId: "ana", email: "ana@example.test", password: "right", confirm: "DELETE" };

const cases: Array<[string, () => Promise<void> | void]> = [
  ["right password and DELETE: signs in again, deletes, then clears the device", async () => {
    const f = fake();
    assert.deepEqual(await deleteMyAccount(f.deps, ask), { ok: true });
    assert.deepEqual(f.log, ["sign-in", "server", "clear"]);
  }],
  ["wrong password never reaches the server", async () => {
    const f = fake();
    assert.deepEqual(await deleteMyAccount(f.deps, { ...ask, password: "wrong" }), { ok: false, reason: "wrong_password" });
    assert.deepEqual(f.log, ["sign-in"]);
  }],
  ["without the word DELETE nothing happens", async () => {
    const f = fake();
    assert.deepEqual(await deleteMyAccount(f.deps, { ...ask, confirm: "yes" }), { ok: false, reason: "confirm_missing" });
    assert.deepEqual(f.log, []);
  }],
  ["delete in small letters or with spaces is fine", async () => {
    const f = fake();
    assert.equal((await deleteMyAccount(f.deps, { ...ask, confirm: " delete " })).ok, true);
  }],
  ["signing in as a different account stops before the server", async () => {
    const f = fake({ signInAgain: async () => "ben" });
    assert.deepEqual(await deleteMyAccount(f.deps, ask), { ok: false, reason: "wrong_password" });
    assert.deepEqual(f.log, []);
  }],
  ["a server failure keeps what is on the device", async () => {
    for (const reason of ["sign_in_again", "not_finished", "anything else"]) {
      const f = fake({ callServer: async () => ({ ok: false, error: reason }) });
      const r = await deleteMyAccount(f.deps, ask);
      assert.equal(r.ok, false);
      assert.equal(r.ok === false && r.reason, reason === "sign_in_again" ? "sign_in_again" : "not_finished");
      assert.equal(f.log.includes("clear"), false);
    }
  }],
  ["trouble clearing the device doesn't hide that the account is gone", async () => {
    const f = fake({ clearDevice: async () => { throw new Error("private mode"); } });
    assert.deepEqual(await deleteMyAccount(f.deps, ask), { ok: true });
  }],
  ["clearing the device empties saved data and both photo databases", async () => {
    const local = new Map([["birthday-adventure-progress", "x"], ["sb-x-auth-token", "x"]]);
    const dropped: string[] = [];
    await clearThisDevice({ clear: () => local.clear() }, {
      deleteDatabase: (name: string) => {
        dropped.push(name);
        const req = {} as { onsuccess?: () => void };
        queueMicrotask(() => req.onsuccess?.());
        return req as IDBOpenDBRequest;
      },
    });
    assert.equal(local.size, 0);
    assert.deepEqual(dropped, [...DEVICE_DATABASES]);
  }],
  ["the database names match the ones the app opens", () => {
    const used = ["src/utils/photoStorage.ts", "src/utils/adminStorage.ts"].map((f) => /const DB_NAME = "([^"]+)"/.exec(readFileSync(f, "utf8"))![1]);
    assert.deepEqual([...DEVICE_DATABASES].sort(), used.sort());
  }],
  ["every failure has its own plain message", () => {
    for (const m of Object.values(DELETE_MESSAGES)) assert.ok(m.length > 20 && !m.includes("—"));
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
