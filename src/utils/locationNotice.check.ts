/**
 * Test cases for the notice that a check-in now sends where you are to the
 * server. Written BEFORE the notice.
 *
 *   node src/utils/locationNotice.check.ts
 *
 * The privacy page promises to say so on the site when something that matters
 * changes. The notice has to say the same as that page, reach everyone who is
 * signed in (signed-out check-ins stay on the phone), and stay closed once
 * someone closes it.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { POLICY_SECTIONS } from "./privacyPolicy.ts";

const load = async () => await import("./locationNotice.ts");
const file = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const phone = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
};
const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };

const cases: Array<[string, () => Promise<void>]> = [
  ["it says what is sent, why, and that it isn't kept or shown", async () => {
    const { NOTICE_TEXT } = await load();
    for (const words of [/check in at a stop with a set place/, /sends where you are to our server/, /to check you're there/, /isn't saved/, /your partner can't see it/])
      assert.match(NOTICE_TEXT, words);
  }],
  ["the privacy page says the same", async () => {
    const { NOTICE_TEXT } = await load();
    const policy = POLICY_SECTIONS.find((s) => s.id === "location")!.paragraphs.join(" ");
    for (const words of ["check in at a stop with a set place", "sends where you are to our server", "to check you're there", "your partner can't see it"]) {
      assert.ok(policy.includes(words), `privacy page: ${words}`);
      assert.ok(NOTICE_TEXT.includes(words), `notice: ${words}`);
    }
    assert.match(policy, /not saved/);
  }],
  ["signed in, it shows on Home and on Stamps", async () => {
    const { showsNotice } = await load();
    assert.ok(showsNotice(phone(), "ana", "/"));
    assert.ok(showsNotice(phone(), "ana", "/stamps"));
  }],
  ["not on the camera, Wrapped, print or other pages", async () => {
    const { showsNotice } = await load();
    for (const path of ["/camera", "/wrapped", "/print/gifts", "/coupons", "/admin"]) assert.ok(!showsNotice(phone(), "ana", path), path);
  }],
  ["signed out, it doesn't show: those check-ins stay on the phone", async () => {
    const { showsNotice } = await load();
    assert.ok(!showsNotice(phone(), undefined, "/"));
  }],
  ["closed once, it stays closed on that phone", async () => {
    const { showsNotice, closeNotice } = await load();
    const store = phone();
    closeNotice(store, "ana");
    assert.ok(!showsNotice(store, "ana", "/"));
    assert.ok(!showsNotice(store, "ana", "/stamps"));
  }],
  ["on a shared phone, the partner still gets to see it", async () => {
    const { showsNotice, closeNotice } = await load();
    const store = phone();
    closeNotice(store, "ana");
    assert.ok(showsNotice(store, "ben", "/"));
  }],
  ["a browser that blocks storage shows it and doesn't crash", async () => {
    const { showsNotice, closeNotice } = await load();
    assert.ok(showsNotice(broken, "ana", "/"));
    closeNotice(broken, "ana");
    assert.ok(showsNotice(null, "ana", "/"));
    closeNotice(null, "ana");
  }],
  ["it links to the privacy page and has a button to close it", async () => {
    const notice = file("src/components/LocationNotice.tsx");
    assert.match(notice, /to="\/privacy"/);
    assert.match(notice, /<button/);
    assert.match(notice, /closeNotice\(/);
    assert.match(notice, /NOTICE_TEXT/);
  }],
  ["it sits in the page on Home and on Stamps, not over it", async () => {
    for (const page of ["src/pages/HomePage.tsx", "src/pages/StampsPage.tsx"]) assert.match(file(page), /<LocationNotice /, page);
    assert.doesNotMatch(file("src/components/LocationNotice.tsx"), /\bfixed\b/);
    assert.doesNotMatch(file("src/SiteGate.tsx"), /<LocationNotice/);
  }],
  ["on Home it comes after Start here", async () => {
    const home = file("src/pages/HomePage.tsx");
    assert.ok(home.indexOf("<LocationNotice ") > home.indexOf("<StartHereCard "));
  }],
];

let bad = 0;
for (const [name, run] of cases) {
  try {
    await run();
    console.log(`pass  ${name}`);
  } catch (e) {
    bad += 1;
    console.log(`FAIL  ${name}\n      ${String((e as Error).message).split("\n")[0]}`);
  }
}
console.log(`${cases.length - bad}/${cases.length} passed`);
if (bad) process.exit(1);
