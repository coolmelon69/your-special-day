/**
 * Test cases for the site's name and description outside its pages: the
 * browser tab, the home screen, and the preview when a link is shared.
 * Written BEFORE the fix.
 *
 *   node src/utils/siteTitle.check.ts
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const NAME = "Your Special Day";
const html = readFileSync("index.html", "utf8");
const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
const meta = (attr: string, name: string) =>
  html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

const cases: Array<[string, () => void]> = [
  ["the browser tab says the site's name", () => assert.equal(html.match(/<title>([^<]*)<\/title>/)?.[1], NAME)],
  ["a shared link shows the site's name", () => {
    assert.equal(meta("property", "og:title"), NAME);
    assert.equal(meta("name", "twitter:title"), NAME);
  }],
  ["the home screen name is the site's name, short enough to fit", () => {
    assert.equal(manifest.name, NAME);
    assert.equal(manifest.short_name, "Special Day");
    assert.equal(meta("name", "apple-mobile-web-app-title"), "Special Day");
    assert.ok(manifest.short_name.length <= 12);
  }],
  ["the description says what the site is, the same everywhere", () => {
    const d = meta("name", "description") ?? "";
    assert.match(d, /stops/);
    assert.match(d, /photos/);
    assert.match(d, /coupons/);
    assert.ok(d.length <= 160, `${d.length} letters`);
    assert.equal(meta("property", "og:description"), d);
    assert.equal(meta("name", "twitter:description"), d);
  }],
  ["the old name and description are gone", () => {
    for (const t of [html, JSON.stringify(manifest)]) {
      assert.doesNotMatch(t, /hehe/i);
      assert.doesNotMatch(t, /nothing to see here/i);
    }
  }],
  ["the tab icon is the site's own file, not a picture on Google", () => {
    const icons = [...html.matchAll(/<link rel="[^"]*icon[^"]*"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(icons.length >= 2);
    for (const href of icons) {
      assert.ok(href.startsWith("/"), href);
      assert.ok(existsSync(`public${href}`), `${href} is missing`);
    }
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
