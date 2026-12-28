/**
 * Test cases for who can open the admin page. Written BEFORE the fix.
 *
 *   node src/utils/adminAccess.check.ts
 *
 * The bug: the page only looked for a note called "admin-session" in the
 * browser, which anyone can write there themselves. It now also needs the
 * signed-in account to be the one that owns the couple, as read from the
 * database.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Input = { session: boolean; checked: boolean; userId: string | null; coupleOwnerId: string | null };
type Module = { adminGate: (i: Input) => "checking" | "login" | "open"; ownsCouple: (userId: string | null | undefined, ownerId: string | null | undefined) => boolean };
const load = async (): Promise<Module> => (await import("./adminAccess.ts")) as unknown as Module;

const strip = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const route = strip("src/components/admin/ProtectedRoute.tsx");
const login = strip("src/pages/AdminLoginPage.tsx");
const nav = strip("src/components/NavigationBar.tsx");
const context = strip("src/contexts/AdventureContext.tsx");

const gate = async (i: Partial<Input>) =>
  (await load()).adminGate({ session: true, checked: true, userId: null, coupleOwnerId: null, ...i });

const cases: Array<[string, () => Promise<void> | void]> = [
  ["the browser note alone, signed out: sent to the sign-in", async () => assert.equal(await gate({}), "login")],
  ["the browser note, signed in as the partner: sent to the sign-in", async () =>
    assert.equal(await gate({ userId: "ben", coupleOwnerId: "ana" }), "login")],
  ["the browser note, signed in with no couple: sent to the sign-in", async () =>
    assert.equal(await gate({ userId: "ben" }), "login")],
  ["the couple's owner gets in", async () =>
    assert.equal(await gate({ userId: "ana", coupleOwnerId: "ana" }), "open")],
  ["the owner without a live session goes through the sign-in page, which starts one", async () =>
    assert.equal(await gate({ session: false, userId: "ana", coupleOwnerId: "ana" }), "login")],
  ["while the account is still being read, nothing of the panel shows", async () => {
    assert.equal(await gate({ checked: false }), "checking");
    assert.equal(await gate({ checked: false, userId: "ana" }), "checking");
    // Even if the ids already match, wait for the check to finish.
    assert.equal(await gate({ checked: false, userId: "ana", coupleOwnerId: "ana" }), "checking");
  }],
  ["no session and still loading: the sign-in page, as before", async () =>
    assert.equal(await gate({ session: false, checked: false }), "login")],
  ["two missing ids are not a match", async () => {
    const { ownsCouple } = await load();
    assert.equal(ownsCouple(null, null), false);
    assert.equal(ownsCouple(undefined, undefined), false);
    assert.equal(ownsCouple("", ""), false);
    assert.equal(ownsCouple("ana", "ana"), true);
  }],
  // The pages need a browser, so these read their code.
  ["the admin page asks the new question", () => {
    assert.match(route, /adminGate\(/);
    assert.match(route, /gate === "checking"/);
    assert.doesNotMatch(route, /const authenticated = isAuthenticated\(\)/);
  }],
  ["the sign-in page never sends someone on because of the note alone", () => {
    assert.doesNotMatch(login, /if \(isAuthenticated\(\)\) goToAdmin\(\)/);
    assert.match(login, /if \(!isOwner\) return;/);
  }],
  ["the menu shows Admin only to the owner", () => {
    assert.doesNotMatch(nav, /const authenticated = isAuthenticated\(\);/);
    assert.match(nav, /ownsCouple\(/);
  }],
  ["the couple is known to belong to the account signed in now", () => {
    assert.match(context, /authChecked && \(!user \|\| coupleCheckedFor === user\.id\)/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
