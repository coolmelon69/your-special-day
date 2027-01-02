/**
 * Each couple runs its own admin panel; a site owner adds only the site lock
 * and, since he asked for it later that day, the crystal ball's switch.
 * His rule, Dec 28 2026. Written BEFORE the change.
 *
 *   node src/utils/coupleSettings.check.ts
 *
 * What the database allows is tested by bash sql/per-couple-settings/run-local.sh.
 * This covers the app's half: what a couple sees when it has or hasn't chosen,
 * that a save sends only what changed, and that no screen still saves for
 * every couple at once.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_TRAINER_CONFIG } from "./trainerCard.ts";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const app = walk("src").filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".check.ts"));
/** Source with comments taken out, so only what runs counts. */
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "");
const using = (what: RegExp) => app.filter((f) => what.test(code(f)));

const ours = {
  trainer_config: { ...DEFAULT_TRAINER_CONFIG, stampXp: { "9:00 AM-Pier": 2 } },
  trainer_card_enabled: false,
  disabled_default_stamps: ["Feast Time"],
  disabled_default_coupons: [3],
};
const starter = { disabledDefaultStamps: ["Melody Hour"], disabledDefaultCoupons: [2] };

const cases: Array<[string, () => Promise<void> | void]> = [
  ["a couple sees its own choices", async () => {
    const { resolveCoupleSettings } = await import("./coupleSettings.ts");
    const got = resolveCoupleSettings(ours, starter);
    assert.deepEqual(got.trainerConfig, ours.trainer_config);
    assert.equal(got.trainerCardEnabled, false);
    assert.deepEqual(got.disabledDefaultStamps, ["Feast Time"]);
    assert.deepEqual(got.disabledDefaultCoupons, [3]);
  }],
  ["a couple that hasn't chosen gets the standard ranks, the card on, and the starting lists", async () => {
    const { resolveCoupleSettings } = await import("./coupleSettings.ts");
    const got = resolveCoupleSettings(null, starter);
    assert.deepEqual(got, { trainerConfig: DEFAULT_TRAINER_CONFIG, trainerCardEnabled: true, ...starter });
  }],
  ["showing everything again is a choice too, not a gap to fill", async () => {
    const { resolveCoupleSettings } = await import("./coupleSettings.ts");
    const got = resolveCoupleSettings({ disabled_default_stamps: [], disabled_default_coupons: [] }, starter);
    assert.deepEqual([got.disabledDefaultStamps, got.disabledDefaultCoupons], [[], []]);
  }],
  ["choosing one thing leaves the rest on the standard", async () => {
    const { resolveCoupleSettings } = await import("./coupleSettings.ts");
    const got = resolveCoupleSettings({ trainer_card_enabled: false, trainer_config: null, disabled_default_stamps: null }, null);
    assert.deepEqual(got, { trainerConfig: DEFAULT_TRAINER_CONFIG, trainerCardEnabled: false, disabledDefaultStamps: [], disabledDefaultCoupons: [] });
  }],
  ["ranks that can't be used fall back to the standard ones", async () => {
    const { resolveCoupleSettings } = await import("./coupleSettings.ts");
    for (const bad of [{}, { tiers: [] }, { weights: {} }]) assert.deepEqual(resolveCoupleSettings({ trainer_config: bad as never }, null).trainerConfig, DEFAULT_TRAINER_CONFIG);
  }],
  ["a save sends only what changed, so two edits can't undo each other", async () => {
    const { coupleSettingsColumns } = await import("./coupleSettings.ts");
    assert.deepEqual(coupleSettingsColumns({ disabledDefaultCoupons: [1] }), { disabled_default_coupons: [1] });
    assert.deepEqual(coupleSettingsColumns({ trainerCardEnabled: false }), { trainer_card_enabled: false });
    assert.deepEqual(coupleSettingsColumns({ disabledDefaultStamps: [], trainerConfig: undefined }), { disabled_default_stamps: [] });
    assert.deepEqual(coupleSettingsColumns({}), {});
  }],

  ["nothing in the app uses the old shared ranks", () => assert.deepEqual(using(/from\("trainer_card_config"\)/), [])],
  ["the only things saved for the whole site are the lock, the crystal ball and Wrapped", () => {
    assert.deepEqual(using(/from\("global_admin_settings"\)/), ["src/utils/supabaseSync.ts"]);
    const sync = code("src/utils/supabaseSync.ts");
    const writes = [...sync.matchAll(/from\("global_admin_settings"\)\s*\.(upsert|insert|update|delete)\(([\s\S]*?)\)\s*\./g)];
    assert.equal(writes.length, 1, "expected exactly one write to the whole-site row");
    assert.equal(writes[0][1], "update");
    assert.match(writes[0][2], /^\{ \[column\]: on, last_modified: now, updated_at: now \}$/);
    assert.match(sync, /\(column: "site_lock_enabled" \| "crystal_ball_enabled" \| "wrapped_enabled" \| "wrapped_custom_audio_enabled", on: boolean\)/);
  }],
  ["stamps, coupons, ranks and diary cards don't ask who owns the site", () => {
    for (const f of ["StampsManager", "CouponsManager", "TrainerLevelsManager", "postcards/PostcardsManager", "PartnerSettings"])
      assert.doesNotMatch(code(`src/components/admin/${f}.tsx`), /isSiteOwner|siteOwner|[Ss]ite owner/, f);
  }],
  ["the trainer card switch sits with the couple's ranks", () => assert.match(code("src/components/admin/TrainerLevelsManager.tsx"), /trainerCardEnabled/)],
  ["another person signing in on the same phone gets their own ranks and switch", () => {
    assert.match(
      code("src/contexts/AdventureContext.tsx"),
      /setTrainerCardEnabled\(null\);\s*setTrainerConfig\(DEFAULT_TRAINER_CONFIG\);[\s\S]{0,900}?\}, \[user\?\.id\]\);/,
    );
  }],

  ["level coins wait for the couple's own ranks, so nobody is paid by the standard ones", () => {
    assert.match(code("src/pages/TrainerCardPage.tsx"), /if \(!user \|\| !trainerConfigReady \|\| stats\.levelNumber < 2\) return;/);
    assert.match(code("src/contexts/AdventureContext.tsx"), /setTrainerConfigReady\(couple\.ok\)/);
  }],

  ["ranks that haven't loaded can't be saved over with the standard ones", () => {
    for (const f of ["StampsManager", "TrainerLevelsManager"]) assert.match(code(`src/components/admin/${f}.tsx`), /if \(!trainerConfigReady\)/, f);
  }],
  ["saving a stop leaves the ranks alone unless its XP changed", async () => {
    const { withStampXp } = await import("./coupleSettings.ts");
    const config = { ...DEFAULT_TRAINER_CONFIG, stampXp: { pier: 2 } };
    assert.equal(withStampXp(config, "pier", 2), config);
    assert.equal(withStampXp(config, "beach", null), config);
    assert.deepEqual(withStampXp(config, "pier", null).stampXp, {});
    assert.deepEqual(withStampXp(config, "beach", 0).stampXp, { pier: 2, beach: 0 });
    assert.deepEqual(withStampXp(config, "beach", 2, "pier").stampXp, { beach: 2 });
    assert.deepEqual(config.stampXp, { pier: 2 });
  }],

  ["the site lock has a page of its own, outside the couple's admin panel", () => {
    assert.ok(existsSync("src/pages/SiteLockPage.tsx"));
    assert.ok(!existsSync("src/components/admin/SiteSettings.tsx"));
    assert.deepEqual(using(/"set_site_lock_password"/), ["src/pages/SiteLockPage.tsx"]);
    const page = code("src/pages/SiteLockPage.tsx");
    assert.match(page, /isSiteOwner/);
    assert.doesNotMatch(page, /isPairOwner|loadCouple|useAdventure/, "it must not depend on having a couple");
  }],
  ["turning the lock on doesn't throw the owner out before they set a password", () => {
    // Pages behind the gate are swapped for the password screen the moment the
    // lock goes on. This one is drawn outside the gate.
    const routes = code("src/App.tsx");
    const outside = routes.slice(routes.indexOf("const SiteOrOpenPage"));
    assert.match(outside, /path="\/site-lock"/);
    assert.doesNotMatch(routes.slice(0, routes.indexOf("const SiteOrOpenPage")), /path="\/site-lock"/);
    assert.doesNotMatch(code("src/SiteGate.tsx"), /site-lock"/);
    // And the password box is there whether the lock is on or off.
    assert.doesNotMatch(code("src/pages/SiteLockPage.tsx"), /\{(lockOn|siteLockEnabled)( === true)? && \(\s*<form/);
  }],
  ["site owners can find it from the account menu and from the admin sign-in", () => {
    for (const f of ["src/components/NavigationBar.tsx", "src/pages/AdminLoginPage.tsx", "src/components/admin/AdminContents.tsx"]) {
      assert.match(code(f), /\/site-lock/, f);
      assert.match(code(f), /[sS]iteOwner/, f);
    }
  }],
  ["a refused save is never shown as saved", () => {
    assert.match(code("src/pages/SiteLockPage.tsx"), /if \(!\(await saveSiteLock\(/);
    for (const f of ["StampsManager", "CouponsManager"]) assert.doesNotMatch(readFileSync(`src/components/admin/${f}.tsx`, "utf8"), /Only the site owner/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n").slice(0, 3).join(" ")); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
