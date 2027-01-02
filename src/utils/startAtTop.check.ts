/**
 * Test cases for where a page opens. Written BEFORE the fix.
 *
 *   node src/utils/startAtTop.check.ts
 *
 * Read from the source. What really happens in a browser is tested outside the repo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const cases: Array<[string, () => void]> = [
  ["inside the app, a page finds its place once the old one has faded out", () => {
    assert.match(read("src/SiteGate.tsx"), /onExitComplete=\{settlePage\}/);
  }],
  ["between the app and the pages outside it, as the page changes", () => {
    assert.match(read("src/App.tsx"), /useLayoutEffect\(settlePage, \[area\]\)/);
  }],
  ["only back and forward return to a place; a link opens the page at its top", () => {
    assert.match(read("src/hooks/useSettlePage.ts"), /useNavigationType\(\) === "POP"/);
  }],
  ["one thing moves the reader: the browser's own memory is off where the site's is on", () => {
    assert.match(read("src/main.tsx"), /keepReaderPlace\(\)/);
    assert.match(read("src/utils/readerPlace.ts"), /scrollRestoration = "manual"/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log(`pass  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${(error as Error).message.split("\n")[0]}`); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
