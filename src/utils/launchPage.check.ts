/**
 * Test cases for items 2 to 5 of the launch page audit. Written BEFORE the fix.
 *
 *   node src/utils/launchPage.check.ts
 *
 * These read the source. What the built site downloads and shows is tested in
 * a real browser, outside the repo.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(file, "utf8");
const FOLDER = "src/components/landing";
/** The little drawings (photo, rubber stamp, QR mark) own their colours. */
const DRAWINGS = `${FOLDER}/KeepsakeArt.tsx`;
const files = ["src/pages/LandingPage.tsx", ...readdirSync(FOLDER).map((name) => join(FOLDER, name))];
const code = files.map(read).join("\n");

const cases: Array<[string, () => void | Promise<void>]> = [
  // --- 2. Loading ----------------------------------------------------------
  ["2 what every visitor downloads first holds no page and no app", () => {
    const first = ["src/App.tsx", "src/main.tsx", "src/components/lazyPage.tsx"].map(read).join("\n");
    assert.deepEqual([...first.matchAll(/^import .* from "(?:@|\.)\/pages\/.*$/gm)].map((m) => m[0]), []);
    for (const heavy of ["AdventureContext", "NavigationBar", "supabaseClient", "Arrival", "SiteGate"]) {
      assert.ok(!new RegExp(`from "[^"]*${heavy}"`).test(first), `${heavy} is still loaded for every visitor`);
    }
  }],
  ["2 the launch page and the app are fetched apart", () => {
    const app = read("src/App.tsx");
    for (const file of ["./SiteGate", "./pages/LandingPage", "./pages/PrivacyPage", "./pages/DeleteAccountPage", "./pages/SiteLockPage"]) {
      assert.ok(app.includes(`lazyPage(() => import("${file}"))`), file);
    }
  }],
  ["2 the app's own pages stay together, so they open with no signal", () => {
    assert.ok(!/import\(/.test(read("src/SiteGate.tsx")));
    assert.match(read("src/SiteGate.tsx"), /import StampsPage from/);
  }],

  // --- 3. Shared links -----------------------------------------------------
  ["3 the launch page's tags are written into its own file", async () => {
    const { launchHtml, LAUNCH_TITLE, LAUNCH_IMAGE } = await import("./launchHtml.ts");
    const html = launchHtml(read("index.html"));
    const all = (pattern: RegExp) => [...html.matchAll(pattern)].map((m) => m[1]);
    assert.deepEqual(all(/<title>([^<]*)<\/title>/g), [LAUNCH_TITLE]);
    for (const [attr, name] of [["name", "description"], ["property", "og:title"], ["property", "og:description"], ["property", "og:type"], ["property", "og:image"], ["property", "og:image:width"], ["property", "og:image:height"], ["property", "og:image:alt"], ["name", "twitter:card"], ["name", "twitter:title"], ["name", "twitter:description"], ["name", "twitter:image"]]) {
      assert.equal(all(new RegExp(`<meta ${attr}="${name}" content="([^"]+)"`, "g")).length, 1, `${name}: exactly one`);
    }
    assert.deepEqual(all(/property="og:image" content="([^"]+)"/g), [LAUNCH_IMAGE]);
    assert.match(LAUNCH_IMAGE, /^https:\/\/special-day-alpha\.vercel\.app\/[\w-]+\.(jpg|png)$/);
    assert.deepEqual(all(/name="twitter:card" content="([^"]+)"/g), ["summary_large_image"]);
    assert.match(html, /<div id="root"><\/div>/);
    assert.match(html, /<link rel="manifest"/);
  }],
  ["3 a page it doesn't recognise stops the build, instead of going live with the wrong tags", async () => {
    const { launchHtml } = await import("./launchHtml.ts");
    assert.throws(() => launchHtml("<html><head></head></html>"));
  }],
  ["3 the page on screen has the same title and description as the preview", () => {
    const page = read("src/pages/LandingPage.tsx");
    assert.match(page, /LAUNCH_TITLE/);
    assert.match(page, /LAUNCH_DESCRIPTION/);
    assert.ok(!/og:|twitter:/.test(page), "the preview's tags live in one place");
  }],
  ["3 the picture is there and small enough for WhatsApp", async () => {
    const { LAUNCH_IMAGE } = await import("./launchHtml.ts");
    const file = `public/${LAUNCH_IMAGE.split("/").pop()}`;
    assert.ok(statSync(file).size < 300_000, `${statSync(file).size} bytes`);
  }],
  ["3 the launch page's address gets that file, and every other address the app's", () => {
    const { rewrites, redirects } = JSON.parse(read("vercel.json"));
    assert.deepEqual(rewrites, [
      { source: "/launch", destination: "/launch.html" },
      { source: "/launch/", destination: "/launch.html" },
      { source: "/(.*)", destination: "/index.html" },
    ]);
    // "/" is a real file on Vercel, which a rewrite can't replace, so the launch address moves on to /launch.
    assert.deepEqual(redirects, [
      { source: "/", has: [{ type: "host", value: "launch-special-day.vercel.app" }], destination: "/launch", permanent: false },
    ]);
  }],

  // --- 4. Repetition -------------------------------------------------------
  ["4 no colour is typed by hand outside the drawings", () => {
    for (const file of files.filter((f) => f !== DRAWINGS)) {
      assert.deepEqual(read(file).match(/#[0-9a-f]{3,8}\b(?!-)|rgba?\(/gi) ?? [], [], file);
    }
  }],
  ["4 the drawings use the site's purple and pink by name", () => {
    assert.ok(!/#9053c6|#d8649e/i.test(read(DRAWINGS)));
  }],
  ["4 no long run of styles is written out twice", () => {
    const seen = new Map<string, number>();
    for (const [, run] of code.matchAll(/"([^"\n]{70,})"/g)) seen.set(run, (seen.get(run) ?? 0) + 1);
    assert.deepEqual([...seen].filter(([run, n]) => n > 1 && /-\[|px-|text-/.test(run)).map(([run, n]) => `${n}x ${run.slice(0, 60)}`), []);
  }],
  ["4 the stop card, coupon, progress bar, film date and rating are each drawn in one place", () => {
    for (const mark of [/'26 08 01/g, /"done", "done", "done", "now"/g, /border-dashed border-launch-perforation/g, /Stamped ✓/g, /\[background-size:/g, /bg-launch-track/g]) {
      assert.ok((code.match(mark) ?? []).length <= 2, `${mark}: ${(code.match(mark) ?? []).length} times`);
    }
  }],
  ["4 no file is longer than 150 lines", () => {
    for (const file of files) {
      const lines = read(file).trimEnd().split("\n").length;
      assert.ok(lines <= 150, `${file}: ${lines}`);
    }
  }],

  // --- 5. Wording ----------------------------------------------------------
  ["5 it says what the app gives you to send: an invite link or code", () => {
    assert.ok(!/private link/i.test(code));
    assert.match(code, /Send your partner your invite link or code/);
    // The app's own buttons, so the two can't drift apart.
    const app = read("src/components/InviteCode.tsx");
    assert.match(app, /Share invite link/);
    assert.match(app, /Copy code/);
  }],

  // --- Left alone ----------------------------------------------------------
  ["1 the launch address still skips the site lock", async () => {
    const { isSiteLockExempt } = await import("./siteAccess.ts");
    assert.equal(isSiteLockExempt("/stamps", "launch-special-day.vercel.app"), true);
    assert.equal(isSiteLockExempt("/stamps", "special-day-alpha.vercel.app"), false);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    await run();
    console.log(`pass  ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n      ${(error as Error).message.split("\n").slice(0, 3).join(" ").slice(0, 260)}`);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
