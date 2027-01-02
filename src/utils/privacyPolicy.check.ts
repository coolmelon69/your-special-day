/**
 * Tests that the privacy policy matches the code. Written BEFORE the policy.
 *
 *   node src/utils/privacyPolicy.check.ts
 *
 * If this fails after a feature change, the site started (or stopped) sending
 * something somewhere, or saving something new. Update the policy text first,
 * then the lists in privacyPolicy.ts.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CONTACT_EMAIL, OUTSIDE_SERVICES, POLICY_SECTIONS, POLICY_SUMMARY, SAVED_TABLES } from "./privacyPolicy.ts";
import { SHARED_MEMORIES_RULE } from "../../supabase/functions/delete-account/handler.ts";
import { isAlwaysOpenPath } from "./siteAccess.ts";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const codeFiles = ["index.html", ...walk("src"), ...walk("supabase/functions")]
  .filter((f) => /\.(ts|tsx|html|css)$/.test(f) && !f.endsWith(".check.ts") && !f.endsWith("privacyPolicy.ts"));
const code = codeFiles.map((f) => readFileSync(f, "utf8")).join("\n");
const text = [...POLICY_SUMMARY, ...POLICY_SECTIONS.flatMap((s) => [s.title, ...s.paragraphs, ...(s.items ?? [])])].join("\n");
const section = (id: string) => {
  const s = POLICY_SECTIONS.find((x) => x.id === id);
  assert.ok(s, `no "${id}" section`);
  return [s.title, ...s.paragraphs, ...(s.items ?? [])].join("\n");
};
const file = (f: string) => readFileSync(f, "utf8");

/** Addresses in the code that never get a visitor's details. */
const NOT_CONTACTED = new Set(["www.w3.org"]);

const cases: Array<[string, () => void]> = [
  ["every outside address in the code belongs to a service the policy names", () => {
    const hosts = new Set([...code.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase()));
    const listed = new Set(OUTSIDE_SERVICES.flatMap((s) => s.hosts));
    const missing = [...hosts].filter((h) => !listed.has(h) && !NOT_CONTACTED.has(h));
    assert.deepEqual(missing, []);
  }],
  ["the policy names no service the code has stopped using", () => {
    const stale = OUTSIDE_SERVICES.flatMap((s) => s.hosts).filter((h) => !code.includes(h));
    assert.deepEqual(stale, []);
  }],
  ["each service is named in the text people read", () => {
    const others = section("others");
    for (const s of OUTSIDE_SERVICES) assert.ok(others.includes(s.name), `${s.name} is missing`);
  }],
  ["Google is described as fonts plus a Maps link you tap, not place photos", () => {
    const google = section("others").split("\n").find((l) => l.startsWith("Google:")) ?? "";
    assert.match(google, /fonts/);
    assert.match(google, /Maps opens only when you tap/);
    assert.doesNotMatch(google, /photos/);
  }],
  ["every table the app reads or writes is accounted for", () => {
    const tables = new Set([...code.matchAll(/\.from\(\s*["'`]([a-z_]+)["'`]/g)].map((m) => m[1]));
    assert.ok(tables.size > 10, "the search for tables found too few");
    const missing = [...tables].filter((t) => !(t in SAVED_TABLES));
    assert.deepEqual(missing, []);
  }],
  ["what each table holds is described in the policy", () => {
    const saved = section("what-we-save").toLowerCase();
    for (const [table, words] of Object.entries(SAVED_TABLES)) {
      if (words !== null) assert.ok(saved.includes(words.toLowerCase()), `${table}: "${words}" is missing`);
    }
  }],
  ["account deletion deals with every table that holds something of yours", () => {
    const sql = file("sql/2026-12-27-account-deletion.sql");
    // Goes by itself with the diary entry or the account it belongs to.
    // push_subscriptions: user_id references auth.users on delete cascade, and
    // delete_account_data deletes the auth user (case 16 in
    // sql/push/2026-12-20-push.test.sql checks the cascade on the database).
    // diary_gifts: from_user and to_user follow auth.users, and triggers give
    // the coins back (part 7 of sql/diary-gifts/diary-gifts.test.sql).
    const followsAlong = new Set(["diary_gifts", "diary_reactions", "couple_hero_copy", "push_subscriptions"]);
    const forgotten = Object.entries(SAVED_TABLES)
      .filter(([table, words]) => words !== null && !followsAlong.has(table) && !new RegExp(`\\b${table}\\b`).test(sql))
      .map(([table]) => table);
    assert.deepEqual(forgotten, []);
  }],
  ["gifts sent with a page are covered: saved, in the notification, and after an account goes", () => {
    assert.equal(SAVED_TABLES.diary_gifts, "gifts you send with a page");
    assert.match(section("others"), /whether a gift came with it, never/);
    assert.match(section("deleting"), /gifts? (they've|you sent)/i);
    assert.match(section("deleting"), /coins/);
  }],
  ["phone notifications are covered as soon as the site asks for them", () => {
    if (/pushManager/i.test(code)) assert.match(text, /notification/i);
  }],
  ["location is explained: what a check-in sends, and what the food idea sends", () => {
    const loc = section("location");
    assert.match(loc, /OpenStreetMap/);
    assert.match(loc, /Groq/);
    assert.match(loc, /our server/);
    assert.match(loc, /not saved|don't save/);
  }],
  ["it says who can see things, including the person running the site", () => {
    assert.match(section("who-sees"), /partner/);
    assert.match(section("who-sees"), /run(s|ning)? (this|the) site/);
  }],
  ["it says that an invite code shows its maker's first name, before anyone links", () => {
    assert.match(section("who-sees"), /invite code can see your first name/);
  }],
  ["it says the phone remembers the setup steps", () => assert.match(section("device"), /setup steps/)],
  ["it says where the data is kept", () => assert.match(section("where"), /Mumbai, India/)],
  ["what happens to shared memories matches the rule the server uses", () => {
    const del = section("deleting");
    if (SHARED_MEMORIES_RULE === "handover") assert.match(del, /stays? with your partner/);
    else assert.doesNotMatch(del, /stays? with your partner/);
    assert.match(del, /can't be undone/);
  }],
  ["it says how to see, fix and get a copy of your information", () => {
    assert.match(section("your-choices"), /copy/);
    assert.match(section("your-choices"), /fix|correct/);
  }],
  ["without a contact address the page is marked as a draft", () => {
    const page = file("src/pages/PrivacyPage.tsx");
    assert.match(page, /CONTACT_EMAIL/);
    assert.match(page, /Draft/);
    if (CONTACT_EMAIL !== null) assert.match(CONTACT_EMAIL, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  }],
  ["there is an address to write to, and the page links it", () => {
    assert.match(CONTACT_EMAIL ?? "", /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    assert.match(file("src/pages/PrivacyPage.tsx"), /mailto:\$\{CONTACT_EMAIL\}/);
  }],
  ["it reads like the rest of the site", () => {
    assert.doesNotMatch(text, /[—–]/);
    assert.doesNotMatch(text, /\b(leverage|utili[sz]e|pursuant|herein|aforementioned|seamless|robust|committed to|value your privacy|at any time)\b/i);
    for (const p of text.split("\n")) assert.ok(p.length <= 330, `too long: ${p.slice(0, 60)}...`);
  }],
  ["both pages open without the site password", () => {
    assert.equal(isAlwaysOpenPath("/privacy"), true);
    assert.equal(isAlwaysOpenPath("/privacy/"), true);
    assert.equal(isAlwaysOpenPath("/delete-account"), true);
  }],
  ["no private page opens by accident", () => {
    for (const p of ["/", "/diary", "/stamps", "/privacyx", "/privacy/../diary", "/admin", "/delete-account/diary", "/Privacy/diary"])
      assert.equal(isAlwaysOpenPath(p), false, p);
  }],
  ["both pages exist and are routed", () => {
    for (const f of ["src/pages/PrivacyPage.tsx", "src/pages/DeleteAccountPage.tsx"]) assert.ok(existsSync(f), f);
    assert.match(file("src/App.tsx"), /isAlwaysOpenPath/);
  }],
  ["people can find the policy: footer, sign-up, first-time setup and account menu", () => {
    for (const f of ["src/components/Footer.tsx", "src/components/AuthForm.tsx", "src/components/TrainerOnboarding.tsx", "src/components/NavigationBar.tsx"])
      assert.match(file(f), /\/privacy/, f);
  }],
  ["people can find account deletion: account menu and the policy page", () => {
    for (const f of ["src/components/NavigationBar.tsx", "src/pages/PrivacyPage.tsx"]) assert.match(file(f), /\/delete-account/, f);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n").slice(0, 4).join(" ")); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
