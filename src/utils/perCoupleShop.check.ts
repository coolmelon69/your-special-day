/**
 * Self-check for the per-couple shop. No test framework:
 *   node src/utils/perCoupleShop.check.ts
 *
 * The behaviour itself (who sees and changes which shop) is tested against a
 * real Postgres in sql/per-couple-shop/run-local.sh. This covers what that
 * can't: the app and the migration agreeing with each other.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ITEM_SHOP_POOL } from "./itemShop.ts";

const migration = readFileSync("sql/per-couple-shop/2026-12-27-per-couple-shop.sql", "utf8");
const manager = readFileSync("src/components/admin/ShopManager.tsx", "utf8").replace(/\s+/g, " ");

// A new couple starts from the standard shop, so its prices have to be the ones
// the app shows before the database answers.
const standard = new Map(
  [...migration.matchAll(/\(null, '([a-z0-9-]+)', (\d+)\)/g)].map(([, slug, price]) => [slug, Number(price)]),
);
assert.equal(standard.size, ITEM_SHOP_POOL.length, "the standard shop carries every item, and no others");
for (const item of ITEM_SHOP_POOL) {
  assert.equal(standard.get(item.slug), item.price, `${item.slug} costs something else in the standard shop`);
}

// The person editing has to know who will see it.
assert.ok(
  manager.includes("This shop belongs to you and your partner. Other couples have their own."),
  "the shop manager says whose shop it is",
);
assert.ok(
  !manager.includes("Only the pair owner can change the shop"),
  "either partner can change the shop now, so the refusal can't say otherwise",
);

console.log("perCoupleShop.check.ts: all assertions passed");
