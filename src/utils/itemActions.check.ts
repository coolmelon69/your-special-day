/**
 * Self-check for which promise an item shows. No test framework:
 *   node src/utils/itemActions.check.ts
 *
 * The admin can rewrite any item's promise in the Shop manager (`item_shop.action`).
 * That custom text has to be the one she reads everywhere the item appears:
 * in the shop before buying, in the Bag before spending it, and on the
 * "used it" fanfare afterwards. The built-in text in `itemActions.ts` is only
 * the fallback for items nobody has rewritten.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ITEM_ACTIONS, resolveAction } from "./itemActions.ts";

const builtIn = ITEM_ACTIONS["potion"].action;

// --- the rule itself --------------------------------------------------------

assert.deepEqual(
  resolveAction("potion", { potion: { action: "Custom potion promise" } }),
  { action: "Custom potion promise", spicy: false },
  "a custom description from the admin wins over the built-in one",
);
assert.equal(
  resolveAction("potion", { potion: { action: "  Padded custom text  " } })?.action,
  "Padded custom text",
  "custom text is trimmed",
);
assert.equal(
  resolveAction("potion", { potion: { action: "   " } })?.action,
  builtIn,
  "a blank custom text falls back to the built-in promise",
);
assert.equal(
  resolveAction("potion", { potion: { action: null } })?.action,
  builtIn,
  "no custom text uses the built-in promise",
);
assert.equal(resolveAction("potion", null)?.action, builtIn, "no shop config loaded yet uses the built-in promise");
assert.equal(resolveAction("potion", {})?.action, builtIn, "an item with no row uses the built-in promise");
assert.equal(
  resolveAction("rare-candy", { "rare-candy": { action: "Custom rare candy" } })?.spicy,
  true,
  "a custom text keeps the item's teasing cover",
);
assert.deepEqual(
  resolveAction("not-a-built-in-item", { "not-a-built-in-item": { action: "Only the admin wrote this" } }),
  { action: "Only the admin wrote this", spicy: false },
  "an item with only a custom promise still shows it",
);
assert.equal(resolveAction("not-a-built-in-item", null), null, "an item with no promise anywhere has none");

// --- every screen uses it -----------------------------------------------------

const shopTab = readFileSync("src/components/ShopTab.tsx", "utf8");
const bagTab = readFileSync("src/components/BagTab.tsx", "utf8");

assert.match(
  shopTab,
  /resolveAction\([^)]*shopConfig\)/,
  "the shop's buy dialog must read the promise through resolveAction with the admin config",
);
assert.match(
  bagTab,
  /const activeAction = active \? resolveAction\(active\.slug, shopConfig\) : null/,
  "the Bag must show the admin's custom promise, not only the built-in one",
);
assert.doesNotMatch(
  bagTab,
  /actionFor\(active\.slug\)/,
  "the Bag must not read the built-in promise directly for the open item",
);
assert.match(
  bagTab,
  /action: activeAction\?\.action/,
  "the used-it fanfare must show the same promise the Bag showed",
);

console.log("itemActions.check: all good");
