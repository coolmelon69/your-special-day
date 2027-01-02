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
  ["a page opened by a link starts at the top, and back and forward are left alone", () => {
    const hook = read("src/hooks/useStartAtTop.ts");
    assert.match(hook, /useNavigationType\(\)/);
    assert.match(hook, /!== "POP"/);
    assert.match(hook, /scrollTo\(0, 0\)/);
  }],
  ["inside the app it waits until the old page has faded out", () => {
    assert.match(read("src/SiteGate.tsx"), /onExitComplete=\{startAtTop\}/);
  }],
  ["between the app and the pages outside it, it happens as the page changes", () => {
    assert.match(read("src/App.tsx"), /useLayoutEffect\(startAtTop, \[area\]\)/);
  }],
  ["a reload keeps the reader's place, now that a page's code comes late", () => {
    assert.match(read("src/main.tsx"), /keepPlaceOnReload\(\)/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log(`pass  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${(error as Error).message.split("\n")[0]}`); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
