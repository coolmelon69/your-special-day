/**
 * Tests for the delete-account function. Written BEFORE handler.ts.
 *
 *   node supabase/functions/delete-account/handler.check.ts
 *
 * Supabase is replaced by a small in-memory storage and account list, so this
 * proves the order and the limits, not Supabase itself. The database half is
 * covered by sql/2026-12-27-account-deletion.test.sql on a real Postgres.
 */
import assert from "node:assert/strict";
import { handleDeleteAccount, RECENT_SIGN_IN_SECONDS, SHARED_MEMORIES_RULE, type DeleteDeps } from "./handler.ts";

const NOW = 1_800_000_000; // seconds
const ANA = "aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-0000-4000-8000-bbbbbbbbbbbb";

const tokenFor = (sub: string, signedInAt: number | null, method = "password") => {
  const payload = { sub, role: "authenticated", amr: signedInAt === null ? undefined : [{ method, timestamp: signedInAt }] };
  return `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
};

const listIn = (files: Set<string>, path: string, offset: number, limit: number) => {
  const names = new Map<string, boolean>();
  for (const f of files) {
    if (!f.startsWith(`${path}/`)) continue;
    const [head, ...rest] = f.slice(path.length + 1).split("/");
    names.set(head, rest.length > 0);
  }
  return [...names].sort().slice(offset, offset + limit).map(([name, isFolder]) => ({ name, isFolder }));
};

const world = (over: Partial<DeleteDeps> = {}) => {
  const files = new Set<string>([
    `${ANA}/trainer/card.jpg`,
    `${ANA}/diary/e1/0.jpg`,
    `${ANA}/diary/e1/1.jpg`,
    ...Array.from({ length: 2300 }, (_, i) => `${ANA}/stop/${i}.jpg`),
    `${BEN}/trainer/card.jpg`,
    `${BEN}/diary/e2/0.jpg`,
  ]);
  const cards = new Set<string>([`${ANA}/k1/front.jpg`, `${ANA}/k1/back.jpg`, `${BEN}/k2/back.jpg`]);
  const audio = new Set<string>([`${ANA}/ours.mp3`, `${BEN}/theirs.mp3`]);
  const accounts = new Set([ANA, BEN]);
  const log: string[] = [];
  const deps: DeleteDeps = {
    getUserId: async (token) => {
      const sub = token.startsWith("h.") ? JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub : null;
      return accounts.has(sub) ? sub : null;
    },
    // Like Supabase: one level at a time, folders have no id, pages are capped.
    listFolder: async (path, offset, limit) => listIn(files, path, offset, limit),
    removeFiles: async (paths) => {
      assert.ok(paths.length <= 1000, "Supabase refuses more than 1000 files in one go");
      log.push("files");
      paths.forEach((p) => files.delete(p));
    },
    getPartnerId: async (userId) => (userId === ANA ? BEN : null),
    cards: {
      listFolder: async (path, offset, limit) => listIn(cards, path, offset, limit),
      removeFiles: async (paths) => { log.push("cards"); paths.forEach((p) => cards.delete(p)); },
      // Like Supabase: copying onto a file that is already there is an error.
      copyFile: async (from, to) => {
        if (!cards.has(from) || cards.has(to)) throw new Error("copy refused");
        cards.add(to);
      },
    },
    audio: {
      listFolder: async (path, offset, limit) => listIn(audio, path, offset, limit),
      removeFiles: async (paths) => { log.push("audio"); paths.forEach((p) => audio.delete(p)); },
    },
    deleteData: async (userId, rule) => {
      log.push(`data:${userId}:${rule}`);
      accounts.delete(userId);
    },
    ...over,
  };
  return { deps, files, cards, audio, accounts, log };
};

const cases: Array<[string, () => Promise<void>]> = [
  ["a person who just signed in can delete their account, files first, then data", async () => {
    const w = world();
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual(r, { status: 200, body: { status: "deleted" } });
    assert.equal([...w.files].filter((f) => f.startsWith(ANA)).length, 0);
    assert.equal([...w.audio].filter((f) => f.startsWith(ANA)).length, 0);
    assert.equal(w.accounts.has(ANA), false);
    assert.equal(w.log[0], "files");
    assert.equal(w.log.at(-1), `data:${ANA}:${SHARED_MEMORIES_RULE}`);
  }],
  ["the partner's files and account are left alone", async () => {
    const w = world();
    await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual([...w.files].sort(), [`${BEN}/diary/e2/0.jpg`, `${BEN}/trainer/card.jpg`]);
    assert.deepEqual([...w.audio], [`${BEN}/theirs.mp3`]);
    assert.equal(w.accounts.has(BEN), true);
  }],
  ["naming somebody else in the request still deletes only the caller", async () => {
    const w = world();
    await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE", userId: BEN, user_id: BEN, id: BEN }, now: NOW });
    assert.equal(w.accounts.has(BEN), true);
    assert.equal(w.accounts.has(ANA), false);
  }],
  ["no token, or a token Supabase does not accept, is refused", async () => {
    for (const token of ["", "garbage", tokenFor("cccccccc-0000-4000-8000-cccccccccccc", NOW)]) {
      const w = world();
      const r = await handleDeleteAccount(w.deps, { token, body: { confirm: "DELETE" }, now: NOW });
      assert.equal(r.status, 401);
      assert.deepEqual(w.log, []);
    }
  }],
  ["a session that signed in too long ago has to enter the password again", async () => {
    for (const at of [NOW - RECENT_SIGN_IN_SECONDS - 1, null]) {
      const w = world();
      const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, at), body: { confirm: "DELETE" }, now: NOW });
      assert.deepEqual(r, { status: 403, body: { error: "sign_in_again" } });
      assert.deepEqual(w.log, []);
    }
  }],
  ["a refreshed token does not count as signing in again", async () => {
    const w = world();
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 5, "token_refresh"), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 403);
  }],
  ["the word DELETE is required", async () => {
    for (const body of [null, {}, { confirm: "delete me" }, { confirm: true }, "DELETE"]) {
      const w = world();
      const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body, now: NOW });
      assert.deepEqual(r, { status: 400, body: { error: "confirm_missing" } });
      assert.deepEqual(w.log, []);
    }
  }],
  ["if the files can't be removed, the account stays so they can try again", async () => {
    const w = world({ removeFiles: async () => { throw new Error("storage down"); } });
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual(r, { status: 500, body: { error: "not_finished" } });
    assert.equal(w.accounts.has(ANA), true);
  }],
  ["files that quietly refuse to go also keep the account", async () => {
    const w = world({ removeFiles: async () => {} });
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 500);
    assert.equal(w.accounts.has(ANA), true);
  }],
  ["if the data step fails, the answer never says deleted", async () => {
    const w = world({ deleteData: async () => { throw new Error("db down"); } });
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual(r, { status: 500, body: { error: "not_finished" } });
  }],
  ["the diary cards they made move to the partner, pictures included", async () => {
    const w = world();
    await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual([...w.cards].sort(), [`${BEN}/k1/back.jpg`, `${BEN}/k1/front.jpg`, `${BEN}/k2/back.jpg`]);
    assert.ok(w.log.indexOf("cards") < w.log.findIndex((l) => l.startsWith("data:")));
  }],
  ["with no partner, their cards go", async () => {
    const w = world({ getPartnerId: async () => null });
    await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.deepEqual([...w.cards], [`${BEN}/k2/back.jpg`]);
  }],
  ["if a card can't be moved, nothing has been deleted yet", async () => {
    const w = world();
    w.deps.cards.copyFile = async () => { throw new Error("storage down"); };
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 500);
    assert.deepEqual(w.log, []);
    assert.equal(w.accounts.has(ANA), true);
  }],
  ["not knowing who the partner is stops it too, or their cards would be lost", async () => {
    const w = world({ getPartnerId: async () => { throw new Error("db down"); } });
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 500);
    assert.deepEqual(w.log, []);
  }],
  ["trying again after a half-finished move works", async () => {
    const w = world();
    w.cards.add(`${BEN}/k1/front.jpg`);
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 200);
    assert.equal([...w.cards].filter((f) => f.startsWith(BEN)).length, 3);
  }],
  ["a photo that lands while the account is being deleted is swept up", async () => {
    const w = world();
    const inner = w.deps.deleteData;
    w.deps.deleteData = async (id, rule) => { await inner(id, rule); w.files.add(`${ANA}/stop/late.jpg`); };
    const r = await handleDeleteAccount(w.deps, { token: tokenFor(ANA, NOW - 20), body: { confirm: "DELETE" }, now: NOW });
    assert.equal(r.status, 200);
    assert.equal(w.files.has(`${ANA}/stop/late.jpg`), false);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
