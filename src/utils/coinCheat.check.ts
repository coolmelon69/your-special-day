/**
 * Self-check for the coin cheat page helpers. No test framework:
 *   node src/utils/coinCheat.check.ts
 *
 * Written before the code (src/utils/coinCheat.ts doesn't exist yet), so this
 * fails until the page is built. See docs/plans/2026-12-19-coin-cheat-page.md.
 */
import assert from "node:assert/strict";
import {
  CHEAT_MAX_PER_GRANT,
  CHEAT_PRESETS,
  cheatErrorMessage,
  cheatTargetsFor,
  validateCheatAmount,
} from "./coinCheat.ts";

// TC-1: the client cap matches the SQL cap.
assert.equal(CHEAT_MAX_PER_GRANT, 500, "client cap is 500, same as grant_coins");

// TC-2: presets are the four quick buttons, all valid, smallest first.
assert.deepEqual([...CHEAT_PRESETS], [50, 100, 250, 500]);
for (const p of CHEAT_PRESETS) assert.deepEqual(validateCheatAmount(String(p)), { ok: true, amount: p });

// TC-3: amount validation — the edges.
assert.deepEqual(validateCheatAmount("1"), { ok: true, amount: 1 }, "1 is the smallest grant");
assert.deepEqual(validateCheatAmount("500"), { ok: true, amount: 500 }, "500 is allowed");
assert.deepEqual(validateCheatAmount(" 120 "), { ok: true, amount: 120 }, "spaces are trimmed");
for (const bad of ["", "0", "-5", "501", "1000", "abc", "12.5", "1e3", "NaN"]) {
  const r = validateCheatAmount(bad);
  assert.equal(r.ok, false, `"${bad}" is refused`);
}
assert.equal(
  (validateCheatAmount("501") as { ok: false; message: string }).message,
  "Up to 500 coins at a time.",
  "over the cap says what the cap is",
);
assert.equal(
  (validateCheatAmount("0") as { ok: false; message: string }).message,
  "Enter at least 1 coin.",
);

// TC-4: who you can top up.
assert.deepEqual(cheatTargetsFor({ isOwner: true, hasPartner: true }), ["me", "partner"]);
assert.deepEqual(cheatTargetsFor({ isOwner: true, hasPartner: false }), ["me"], "no partner linked: self only");
assert.deepEqual(cheatTargetsFor({ isOwner: false, hasPartner: true }), [], "the partner gets no targets");
assert.deepEqual(cheatTargetsFor({ isOwner: false, hasPartner: false }), [], "a solo non-owner gets no targets");

// TC-5: server errors become plain words.
assert.equal(
  cheatErrorMessage("only the pair owner can grant coins"),
  "Only the setter can use cheats.",
);
assert.equal(
  cheatErrorMessage("grant amount exceeds the 500 coin cap"),
  "Up to 500 coins at a time.",
);
assert.equal(
  cheatErrorMessage("grant target must be yourself or your partner"),
  "You can only top up yourself or your linked partner.",
);
assert.equal(
  cheatErrorMessage("Could not find the function public.grant_coins(p_amount, p_note, p_target)"),
  "The cheat isn't set up in the database yet. Run sql/2026-12-19-coin-cheat.sql first.",
);
assert.equal(cheatErrorMessage(""), "Couldn't add coins. Check your connection and try again.");
assert.equal(cheatErrorMessage("some new error"), "some new error", "unknown server text is passed through");

console.log("coinCheat.check: all helper cases pass");
