/**
 * Each couple has its own coin amounts. Written BEFORE the app change.
 *
 *   node src/utils/coinRewardsPerCouple.check.ts
 *
 * What the database does with them is tested by
 * bash sql/per-couple-coins/run-local.sh. This covers the app's half: the
 * standard amounts are the same number in both places, and amounts read for
 * one person are never kept for the next.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_REWARDS } from "./coinRewardKeys.ts";

const sql = readFileSync("sql/per-couple-coins/2026-12-28-per-couple-coins.sql", "utf8");
const standard = Object.fromEntries([...sql.matchAll(/^\s*\(null, '(\w+)', (\d+)\)/gm)].map(([, key, n]) => [key, Number(n)]));
// The diary page's row came later, and was given to every shop at once.
const pageSql = readFileSync("sql/diary-gifts/2027-01-02-diary-gifts.sql", "utf8");
standard.page = Number(/'page', (\d+) from public\.coin_rewards/.exec(pageSql)?.[1]);
assert.deepEqual(standard, DEFAULT_REWARDS, "the standard amounts drifted between coinRewardKeys.ts and the database");
assert.doesNotMatch(sql, /is_pair_owner\(\)/, "being any couple's owner must never be enough to change amounts");

const context = readFileSync("src/contexts/AdventureContext.tsx", "utf8");
assert.match(
  context,
  /rewardsRef\.current = null;\s*\}, \[user\?\.id, couple\?\.id\]\);/,
  "the amounts read for one account or couple are still used after signing in as another or linking a partner",
);

console.log("coinRewardsPerCouple.check.ts: all assertions passed");
