/**
 * Tests that reading a row that may not exist isn't an error. Written before
 * the change.
 *
 *   node src/utils/emptyReads.check.ts
 *
 * `.single()` makes the server answer 406 when there is no row, and the browser
 * logs that however the code treats it. Signed out there is no shop to read, so
 * every page load logged one. `.maybeSingle()` answers 200 with nothing.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};
const body = (file: string, name: string): string => {
  const code = readFileSync(file, "utf8");
  const from = code.indexOf(`export const ${name} =`);
  assert.ok(from >= 0, `${name} not found`);
  const end = code.indexOf("\n};", from);
  return code.slice(from, end).replace(/\/\/.*$/gm, "");
};
for (const [file, name] of [
  ["src/utils/itemShopConfig.ts", "loadShopOpen"],
  ["src/utils/supabaseSync.ts", "loadCouponAchievements"],
  ["src/utils/supabaseSync.ts", "loadAdminSettings"],
] as const) {
  test(`${name} allows for no row`, () => {
    assert.match(body(file, name), /\.maybeSingle\(\)/);
    assert.doesNotMatch(body(file, name), /\.single\(\)/);
  });
}
test("with no row the shop still counts as open", () => {
  assert.match(body("src/utils/itemShopConfig.ts", "loadShopOpen"), /return data\?\.open \?\? true;/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
