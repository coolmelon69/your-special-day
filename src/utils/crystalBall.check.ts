/**
 * The site owner's switch for the crystal ball. His ask, Dec 28 2026: a toggle
 * on the owner page. Written BEFORE the change.
 *
 *   node src/utils/crystalBall.check.ts
 *
 * Who may change it is tested by bash sql/crystal-ball-switch/run-local.sh.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const app = walk("src").filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
/** Source with comments taken out, so only what runs counts. */
const code = (f: string) => (existsSync(f) ? readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "") : "");
const using = (what: RegExp) => app.filter((f) => what.test(code(f)));

/** A phone's storage, handed over as a function because just reaching for it can throw. */
const phone = (full = false) => {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => { if (storage.full) throw new Error("full"); kept.set(k, v); },
    removeItem: (k: string) => void kept.delete(k),
    full,
  };
  return Object.assign(() => storage, { fill: () => { storage.full = true; } });
};
const boom = () => { throw new Error("blocked"); };
const rule = async () => (await import("./crystalBall.ts")).crystalBallShows;

const cases: Array<[string, () => Promise<void> | void]> = [
  ["it shows when the switch is on, and not when it's off", async () => {
    const shows = await rule();
    assert.equal(shows(true, phone()), true);
    assert.equal(shows(false, phone()), false);
  }],
  ["when the switch can't be read, this phone's last answer stands", async () => {
    const shows = await rule();
    const p = phone();
    shows(false, p);
    assert.equal(shows(null, p), false);
    shows(true, p);
    assert.equal(shows(null, p), true);
  }],
  ["a phone that has never read it doesn't guess: no crystal ball", async () => {
    assert.equal((await rule())(null, phone()), false);
  }],
  ["a phone that won't keep anything still follows the switch", async () => {
    const shows = await rule();
    for (const blocked of [boom, () => ({ getItem: boom, setItem: boom, removeItem: boom })]) {
      assert.equal(shows(true, blocked), true);
      assert.equal(shows(false, blocked), false);
      assert.equal(shows(null, blocked), false);
    }
  }],
  ["a full phone that can't save \"off\" doesn't keep the old \"on\"", async () => {
    const shows = await rule();
    const p = phone();
    shows(true, p);
    p.fill();
    assert.equal(shows(false, p), false);
    assert.equal(shows(null, p), false);
  }],
  ["junk left in the phone's storage isn't taken for on", async () => {
    assert.equal((await rule())(null, () => ({ getItem: () => "{oops", setItem: () => {}, removeItem: () => {} })), false);
  }],

  ["the home page is the only place that draws it, and it asks the switch first", () => {
    assert.deepEqual(using(/<FortuneTellerSection/), ["src/pages/HomePage.tsx"]);
    assert.deepEqual(using(/<CrystalBall\b/), ["src/components/FortuneTellerSection.tsx"]);
    assert.match(code("src/pages/HomePage.tsx"), /\{\w+ && <FortuneTellerSection \/>\}/);
  }],
  ["nothing else asks it for answers", () => assert.deepEqual(using(/\bgeneratePrediction\(/), ["src/components/FortuneTellerSection.tsx", "src/utils/aiService.ts"])],
  ["no menu, link or address leads to it", () => assert.deepEqual(using(/#fortune-teller|path="[^"]*(crystal|fortune)/i), [])],
  ["the switch is on the site owner's page and nowhere else", () => {
    assert.deepEqual(using(/\bsaveCrystalBall\(/), ["src/pages/SiteLockPage.tsx"]);
    assert.deepEqual(using(/crystal_ball_enabled/), ["src/utils/supabaseSync.ts"]);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n").slice(0, 3).join(" ")); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
