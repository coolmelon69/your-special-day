/**
 * Birthday is optional during first-time setup.
 *
 *   node src/utils/optionalBirthday.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { birthdayAllowed, storedBirthday } from "./birthday.ts";

const read = (file: string) => readFileSync(file, "utf8");
const today = "2027-01-02";

const cases: Array<[string, () => void]> = [
  ["an empty birthday can be skipped, and a future one cannot", () => {
    assert.equal(birthdayAllowed("", today), true);
    assert.equal(birthdayAllowed("2000-01-01", today), true);
    assert.equal(birthdayAllowed(today, today), true);
    assert.equal(birthdayAllowed("2027-01-03", today), false);
  }],
  ["an empty value is stored as NULL, never as a blank date", () => {
    assert.equal(storedBirthday(""), null);
    assert.equal(storedBirthday("   "), null);
    assert.equal(storedBirthday(null), null);
    assert.equal(storedBirthday("2000-01-01"), "2000-01-01");
  }],
  ["setup, profile writes and the privacy policy all treat birthday as optional", () => {
    const setup = read("src/components/TrainerOnboarding.tsx");
    assert.match(setup, /birthdayAllowed/);
    assert.match(setup, /\(optional\)/);
    assert.match(setup, /htmlFor="birthday"/);
    assert.match(setup, /Skip/);
    const profile = read("src/utils/profile.ts");
    assert.match(profile, /birthday: string \| null/);
    assert.match(profile, /storedBirthday/);
    assert.match(read("src/utils/privacyPolicy.ts"), /including your birthday, is optional/);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n")[0]); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
