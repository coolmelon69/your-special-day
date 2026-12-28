/**
 * Test cases for who can open the admin page. Written BEFORE the fix.
 *
 *   node src/utils/adminAccess.check.ts
 *
 * The bug: the page only looked for a note called "admin-session" in the
 * browser, which anyone can write there themselves. It now also needs the
 * signed-in account to be the one that runs the date, as read from the
 * database.
 *
 * Dec 28 2026: someone with no partner runs their own date, so they get in
 * too. Only a partner who joined someone else's stays out. "No partner" has to
 * be a real answer from the database: a failed read is not one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Account = { checked: boolean; failed: boolean; userId: string | null; coupleOwnerId: string | null };
type Module = { adminGate: (i: Account & { session: boolean }) => "checking" | "failed" | "login" | "open"; runsTheDate: (a: Account) => boolean };
const load = async (): Promise<Module> => (await import("./adminAccess.ts")) as unknown as Module;

const strip = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const route = strip("src/components/admin/ProtectedRoute.tsx");
const login = strip("src/pages/AdminLoginPage.tsx");
const nav = strip("src/components/NavigationBar.tsx");
const context = strip("src/contexts/AdventureContext.tsx");
const link = strip("src/components/LinkPartner.tsx");
const invite = strip("src/components/admin/PartnerLink.tsx").replace(/\s+/g, " ");

const known = { checked: true, failed: false, userId: null, coupleOwnerId: null };
const gate = async (i: Partial<Account & { session: boolean }>) => (await load()).adminGate({ session: true, ...known, ...i });

const cases: Array<[string, () => Promise<void> | void]> = [
  ["the browser note alone, signed out: sent to the sign-in", async () => assert.equal(await gate({}), "login")],
  ["signed in with no partner: in, to set up their own date", async () => assert.equal(await gate({ userId: "ben" }), "open")],
  ["someone waiting for a partner to use their code: in", async () =>
    assert.equal(await gate({ userId: "ana", coupleOwnerId: "ana" }), "open")],
  ["the couple's owner gets in", async () =>
    assert.equal(await gate({ userId: "ana", coupleOwnerId: "ana" }), "open")],
  ["the browser note, signed in as the partner: sent to the sign-in", async () =>
    assert.equal(await gate({ userId: "ben", coupleOwnerId: "ana" }), "login")],
  ["the owner without a live session goes through the sign-in page, which starts one", async () =>
    assert.equal(await gate({ session: false, userId: "ana", coupleOwnerId: "ana" }), "login")],
  ["while the account is still being read, nothing of the panel shows", async () => {
    assert.equal(await gate({ checked: false }), "checking");
    assert.equal(await gate({ checked: false, userId: "ana" }), "checking");
    // Even if the ids already match, wait for the check to finish.
    assert.equal(await gate({ checked: false, userId: "ana", coupleOwnerId: "ana" }), "checking");
  }],
  ["the couple couldn't be read: that is not \"no partner\", so it stays shut", async () => {
    assert.equal(await gate({ checked: false, failed: true, userId: "ben" }), "failed");
    assert.equal(await gate({ checked: true, failed: true, userId: "ben" }), "failed");
  }],
  ["no session and still loading: the sign-in page, as before", async () =>
    assert.equal(await gate({ session: false, checked: false }), "login")],
  ["the sign-in page and the menu ask the same question", async () => {
    const { runsTheDate } = await load();
    assert.equal(runsTheDate({ ...known, userId: "ben" }), true);
    assert.equal(runsTheDate({ ...known, userId: "ana", coupleOwnerId: "ana" }), true);
    assert.equal(runsTheDate({ ...known, userId: "ben", coupleOwnerId: "ana" }), false);
    assert.equal(runsTheDate(known), false);
    assert.equal(runsTheDate({ ...known, userId: "" }), false);
    assert.equal(runsTheDate({ ...known, userId: "ben", checked: false }), false);
    assert.equal(runsTheDate({ ...known, userId: "ben", failed: true }), false);
  }],
  // The pages need a browser, so these read their code.
  ["the admin page asks the new question", () => {
    assert.match(route, /adminGate\(/);
    assert.match(route, /gate === "checking"/);
    assert.match(route, /gate === "failed"/);
    assert.doesNotMatch(route, /const authenticated = isAuthenticated\(\)/);
  }],
  ["the sign-in page never sends someone on because of the note alone", () => {
    assert.doesNotMatch(login, /if \(isAuthenticated\(\)\) goToAdmin\(\)/);
    assert.match(login, /runsTheDate\(adminAccount\)/);
    assert.match(login, /if \(!mayOpen\) return;/);
  }],
  ["the menu shows Admin only to someone the page lets in", () => {
    assert.doesNotMatch(nav, /const authenticated = isAuthenticated\(\);/);
    assert.match(nav, /runsTheDate\(adminAccount\)/);
    assert.doesNotMatch(nav, /loadCouple|isPairOwner/);
  }],
  ["the couple is known to belong to the account signed in now", () => {
    assert.match(context, /authChecked && \(!user \|\| coupleCheckedFor === user\.id\)/);
  }],
  ["a code nobody has used yet doesn't count as being linked", () => {
    assert.match(context, /isLinked: Boolean\(couple\?\.partnerId\)/);
  }],
  ["before someone types a code in, they are told their own date goes, and how to keep it", () => {
    assert.match(link, /Anything you set up or collected on your own is <strong>deleted<\/strong>/);
    assert.match(link, /send them your code instead/);
    assert.match(invite, /anything they set up or collected on their own/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
