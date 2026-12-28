/**
 * Tests that the Google Places key is gone from the site. Written BEFORE the removal.
 *
 *   node src/utils/noGoogleKey.check.ts          checks the source
 *   node src/utils/noGoogleKey.check.ts dist     also checks a built site
 *
 * Everything under VITE_ is copied into the public JavaScript, so the key was
 * readable by anyone. The cafe search and Google's place photos were its only
 * users. Links that open Google Maps need no key, and they stay.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const read = (f: string) => readFileSync(f, "utf8");
const isText = (f: string) => /\.(tsx?|jsx?|mjs|html|css|json|map|txt)$/.test(f);

const siteFiles = ["index.html", ...walk("src"), ...walk("public"), ...walk("supabase/functions")]
  .filter((f) => isText(f) && !f.endsWith(".check.ts"));
const filesWith = (files: string[], pattern: RegExp) => files.filter((f) => pattern.test(read(f)));

/** A Google API key, whatever variable it came from. */
const GOOGLE_KEY = /AIza[0-9A-Za-z_-]{35}/;
const PLACES_LOOKUP = /maps\.googleapis\.com|places\.googleapis\.com|maps\.places/;

const cases: Array<[string, () => void | Promise<void>]> = [
  ["the site never reads a Google key", () =>
    assert.deepEqual(filesWith(siteFiles, /GOOGLE_PLACES_API_KEY/), [])],
  ["no Google key is written into the code", () =>
    assert.deepEqual(filesWith(siteFiles, GOOGLE_KEY), [])],
  ["the site never looks a place up on Google", () =>
    assert.deepEqual(filesWith(siteFiles, PLACES_LOOKUP), [])],
  ["nothing goes through corsproxy", () =>
    assert.deepEqual(filesWith(siteFiles, /corsproxy/i), [])],
  ["the setup notes don't ask for a Google key", () =>
    assert.deepEqual(filesWith([".env.example", "README.md"], /GOOGLE_PLACES|Places API/i), [])],
  ["the cafe form has no Google search box", () => {
    assert.equal(existsSync("src/components/cafes/PlaceLinkField.tsx"), false);
    assert.doesNotMatch(read("src/components/cafes/PlaceSheet.tsx"), /PlaceLinkField/);
  }],
  // What has to survive the removal.
  ["Fortune Teller cards stay, and still open Google Maps", () => {
    const section = read("src/components/FortuneTellerSection.tsx");
    assert.match(section, /<LocationCard/);
    assert.match(section, /searchUrl=\{getLocationShareUrl\(spot\)\}/);
    assert.match(read("src/components/LocationCard.tsx"), /href=\{searchUrl\}/);
  }],
  ["cafes still show the couple's own photo", () => {
    for (const f of ["PlaceRow", "PlaceDetailSheet"])
      assert.match(read(`src/components/cafes/${f}.tsx`), /useSignedCafePhoto\(place\??\.photo_url\)/, f);
  }],
  ["editing a cafe never wipes a Maps link saved earlier", () => {
    const sheet = read("src/components/cafes/PlaceSheet.tsx");
    assert.match(sheet, /gmaps_place_id: place\.gmaps_place_id/);
    assert.match(sheet, /gmaps_place_id: form\.gmaps_place_id/);
  }],
];

const built = process.argv[2];
if (built) {
  const files = walk(built).filter(isText);
  cases.push(
    ["built site: there is JavaScript to look through", () => assert.ok(files.some((f) => f.endsWith(".js")))],
    ["built site: no Google key", () => assert.deepEqual(filesWith(files, GOOGLE_KEY), [])],
    ["built site: no place lookups on Google", () => assert.deepEqual(filesWith(files, PLACES_LOOKUP), [])],
    ["built site: no corsproxy", () => assert.deepEqual(filesWith(files, /corsproxy/i), [])],
  );
}

let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.replace(/\s+/g, " ").slice(0, 260)); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
