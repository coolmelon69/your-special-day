/**
 * Self-check for what the site gate shows on first paint. No framework:
 *   node src/utils/siteGate.check.ts
 *
 * The bug: with the site password switched OFF, the password screen flashed
 * for 1–2 seconds on every visit, then vanished. The toggle loads from
 * Supabase; until it arrives it is unknown (null), and the gate treated
 * unknown as "locked", so it drew the password screen first.
 */
import assert from "node:assert/strict";
import { siteGateView } from "./siteAccess.ts";

// 1. The regression: setting still loading, private page, not unlocked.
//    Must NOT be the password screen (that is the flash), and must NOT be the
//    site either (the lock might be on). A neutral splash is the only answer.
assert.equal(siteGateView(null, true), "loading", "loading toggle must not flash the password screen");

// 2. Once the toggle arrives, each case lands where it should.
assert.equal(siteGateView(false, true), "site", "lock off: straight into the site");
assert.equal(siteGateView(true, true), "lockscreen", "lock on + not unlocked: password screen");
assert.equal(siteGateView(true, false), "site", "lock on + unlocked: site");
assert.equal(siteGateView(false, false), "site");

// 3. No wait where none is needed: an unlocked session, or the public /cafes
//    pages (passwordLocked false), show the site even while the toggle loads.
assert.equal(siteGateView(null, false), "site", "unlocked or public page never waits on the toggle");

// 4. Safety kept: while loading, a locked visitor never sees the site.
assert.notEqual(siteGateView(null, true), "site", "a slow load must never expose the site");

assert.equal(siteGateView(true, true, true), "site", "lock-exempt launch request never waits on the toggle");
assert.equal(siteGateView(null, true, true), "site", "lock-exempt launch request never shows the password screen");
assert.equal(siteGateView(true, true, false), "lockscreen");

console.log("siteGate.check.ts: all assertions passed");
