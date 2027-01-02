/**
 * Self-check for the items a couple makes for its own shop. No test framework:
 *   node src/utils/customItems.check.ts
 *
 * Written before the feature. Who may see or change a shop is the database's
 * job and is tested in sql/per-couple-shop/. This covers what the app decides:
 * what the form accepts, what it sends, what the shelf says and what the bag
 * shows for something that was bought earlier.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CUSTOM_ICONS, CUSTOM_TINTS, ICON_LABEL, TINTS, artDataUri, artMarkup } from "./customItemArt.ts";
import {
  MAX_ACTION,
  MAX_NAME,
  MAX_NUMBER,
  TIER_INFO,
  authorLine,
  changesOf,
  customItemsIn,
  draftFor,
  emptyDraft,
  errorsOf,
  isCustomSlug,
  priceHint,
  savedText,
  stockText,
  tileState,
  wholeNumber,
} from "./customItems.ts";
import { heldInBag, itemLook, parseItems, withBagCopy } from "./bagItems.ts";
import { resolveAction } from "./itemActions.ts";
import { ITEM_SHOP_POOL, tierOf } from "./itemShop.ts";
import { fetchItemDetails } from "./pokeItems.ts";

const ME = "11111111-1111-1111-1111-111111111111";
const SAM = "22222222-2222-2222-2222-222222222222";
const SLUG = "custom-33333333-3333-3333-3333-333333333333";

const row = {
  slug: SLUG,
  price: 8,
  stock: null as number | null,
  action: "I bring you breakfast in bed.",
  hidden: false,
  name: "Breakfast in bed",
  icon: "cup",
  tint: "butter",
  covered: false,
  createdBy: ME as string | null,
  editedBy: null as string | null,
};

// --- the pictures -------------------------------------------------------------

assert.deepEqual(
  [...CUSTOM_ICONS],
  ["cup", "flower", "ticket", "cake", "note", "car", "blanket", "camera", "dice", "star", "letter", "umbrella"],
  "the twelve pictures the database accepts, in the mockup's order",
);
assert.deepEqual(
  [...CUSTOM_TINTS],
  ["lilac", "rose", "butter", "mint", "sky", "peach"],
  "the six colours the database accepts",
);
for (const icon of CUSTOM_ICONS) {
  assert.ok(ICON_LABEL[icon], `${icon} has a name for a screen reader`);
  for (const tint of CUSTOM_TINTS) {
    const uri = artDataUri(icon, tint);
    assert.ok(uri.startsWith("data:image/svg+xml,"), `${icon} is a data URI`);
    assert.doesNotMatch(uri.slice(19), /[#<>"\s]/, `${icon}/${tint} is fully URL-encoded, so an <img> can load it`);
    const svg = decodeURIComponent(uri.slice(19));
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]* viewBox="0 0 48 48"/, "a stand-alone SVG needs its namespace");
    assert.ok(svg.includes(TINTS[tint].fill), `${icon} is drawn in ${tint}`);
    assert.doesNotMatch(svg, /fill="[CW]"/, `${icon} has no unfilled placeholder left`);
  }
}
// The icon comes out of a row the partner can write, so it only ever picks from the list.
assert.equal(artMarkup("<script>", "constructor"), artMarkup("star", "lilac"), "an unknown picture falls back to a known one");
assert.equal(artMarkup(null, undefined), artMarkup("star", "lilac"), "a missing picture falls back too");

// --- which rows are theirs ------------------------------------------------------

assert.equal(isCustomSlug(SLUG), true);
assert.ok(ITEM_SHOP_POOL.every((item) => !isCustomSlug(item.slug)), "no standard item reads as a custom one");
assert.deepEqual(customItemsIn(null), [], "no config yet means no shelf");
const potion = { slug: "potion", price: 6, stock: null, action: null, hidden: false };
assert.deepEqual(
  customItemsIn({
    potion,
    [SLUG]: row,
    "custom-b": { ...row, slug: "custom-b", name: "Zoo day", price: 3, hidden: true },
    "custom-a": { ...row, slug: "custom-a", name: "A walk" },
  }).map((item) => item.name),
  ["Zoo day", "A walk", "Breakfast in bed"],
  "only custom rows, cheapest first and then by name, hidden ones included",
);

// --- the form -------------------------------------------------------------------

assert.equal(MAX_NAME, 28);
assert.equal(MAX_ACTION, 140);
assert.equal(wholeNumber(" 12 ", 1), 12);
for (const bad of ["", "0", "-1", "1.5", "1e3", "abc", "10000", "٣"]) {
  assert.equal(wholeNumber(bad, 1), null, `"${bad}" is not a price`);
}
assert.equal(wholeNumber("0", 0), 0, "stock can be 0, which is sold out");

const filled = { ...emptyDraft(), name: "Kitchen dance", action: "One slow song.", price: "6" };
assert.deepEqual(errorsOf(filled, true), {});
assert.deepEqual(
  errorsOf({ ...emptyDraft(), name: "  ", action: " ", price: "" }, true),
  { name: "Give it a name.", action: "Say what the buyer gets.", price: "Set a price." },
);
assert.equal(errorsOf({ ...filled, price: "0" }, true).price, "Use a whole number from 1 to 9999.");
assert.equal(errorsOf({ ...filled, name: "x".repeat(29) }, true).name, "Keep the name to 28 characters.");
assert.equal(errorsOf({ ...filled, name: ` ${"x".repeat(28)} ` }, true).name, undefined, "spaces round a name don't count");
assert.equal(errorsOf({ ...filled, action: "x".repeat(141) }, true).action, "Keep it to 140 characters.");
assert.equal(errorsOf({ ...filled, action: "x".repeat(141) }, false).action, undefined, "a standard promise written in admin can be longer");
assert.equal(errorsOf({ ...filled, name: "" }, false).name, undefined, "a standard item's name isn't asked for");
assert.equal(errorsOf({ ...filled, limited: true, stock: "" }, true).stock, "Say how many, or choose No limit.");
assert.equal(errorsOf({ ...filled, limited: true, stock: "two" }, true).stock, "Use a whole number from 0 to 9999.");
assert.equal(errorsOf({ ...filled, limited: false, stock: "two" }, true).stock, undefined, "the number is ignored with no limit");

// --- what a save sends ------------------------------------------------------------

const start = draftFor(row, row.action);
assert.deepEqual(changesOf(start, start, true, null), {}, "nothing changed, nothing sent");
assert.deepEqual(
  changesOf(start, { ...start, name: " Breakfast on the balcony ", price: "9", covered: true }, true, null),
  { name: "Breakfast on the balcony", price: 9, covered: true },
  "only what changed is sent, trimmed, so a partner's purchase or hide in the meantime isn't undone",
);
assert.deepEqual(changesOf(start, { ...start, limited: true, stock: "3" }, true, null), { stock: 3 });
const limited = draftFor({ ...row, stock: 3 }, row.action);
assert.equal(limited.limited, true);
assert.deepEqual(changesOf(limited, { ...limited, limited: false }, true, null), { stock: null }, "no limit is sent as null");
const std = draftFor({ ...potion, action: "Mine" }, "Mine");
assert.deepEqual(changesOf(std, { ...std, action: "Built in" }, false, "Built in"), { action: null }, "back to the built-in promise clears ours");
assert.deepEqual(changesOf(std, { ...std, action: "Other", icon: "car", name: "No" }, false, "Built in"), { action: "Other" }, "a standard item never sends a name or a picture");

// --- the price decides the shelf ------------------------------------------------------

const bands = { pocket: [1, 8], saving: [9, 16], prime: [17, 9999] } as const;
for (const [tier, [low, high]] of Object.entries(bands)) {
  assert.equal(tierOf(low), tier);
  assert.equal(tierOf(high), tier);
}
assert.deepEqual([TIER_INFO.pocket.band, TIER_INFO.saving.band, TIER_INFO.prime.band], ["Under 9", "9 to 16", "17 and up"]);
assert.equal(priceHint(null, 1), "Type a price to see which shelf it lands on.");
assert.equal(priceHint(1, 1), "1 coin puts it on \"Pocket money\", open from level 1.");
assert.equal(
  priceHint(12, 1),
  "12 coins puts it on \"Worth saving for\", opens at level 2. You're at level 1, so it stays locked for you for now.",
);
assert.equal(priceHint(12, null), "12 coins puts it on \"Worth saving for\", opens at level 2.", "level not known yet, so don't guess");

// Sam's level isn't readable from here, so nothing may claim Sam can buy it today.
assert.equal(savedText({ ...row, price: 5 }, 1, "Sam"), "You can both buy it for 5 coins.");
assert.equal(savedText({ ...row, price: 12 }, 3, "Sam"), "You can buy it for 12 coins, and Sam can from level 2.");
assert.equal(savedText({ ...row, price: 20 }, 2, "your partner"), "You can both buy it from level 3.");
assert.equal(savedText({ ...row, price: 20 }, null, "Sam"), "You can both buy it from level 3.");
assert.equal(savedText({ ...row, stock: 0 }, 3, "Sam"), "It shows as sold out until you add more.");
assert.equal(savedText({ ...row, hidden: true }, 3, "Sam"), "It's still hidden. Show it when you want it back in the shop.");

const tile = { price: 12, stock: null, held: 0, coins: 20, locked: false, gateName: "Trainer" };
assert.equal(tileState(tile).text, "View");
assert.equal(tileState({ ...tile, locked: true, stock: 0, held: 2 }).text, "Trainer", "locked wins, as in the shop window and the buy dialog");
assert.equal(tileState({ ...tile, stock: 0, held: 2 }).text, "Sold out");
assert.deepEqual([tileState({ ...tile, held: 2 }).text, tileState({ ...tile, held: 2 }).say], ["×2", "2 in your bag"]);
assert.deepEqual([tileState({ ...tile, coins: 11 }).text, tileState({ ...tile, coins: 11 }).say], ["1 more", "1 more coin to go"]);
assert.equal(tileState({ ...tile, stock: 3 }).text, "3 left");
assert.equal(tileState({ ...tile, stock: 4 }).text, "View");

assert.deepEqual([stockText(null), stockText(0), stockText(2)], ["No limit", "Sold out", "2 left"]);

// --- who made it ----------------------------------------------------------------------

assert.equal(authorLine(row, ME, "Sam"), "You made it");
assert.equal(authorLine({ ...row, createdBy: SAM, editedBy: ME }, ME, "Sam"), "Sam made it, you changed it");
assert.equal(authorLine({ ...row, editedBy: ME }, ME, "Sam"), "You made it", "changing your own item isn't news");
assert.equal(authorLine({ ...row, editedBy: SAM }, ME, "your partner"), "You made it, your partner changed it");
assert.equal(authorLine({ ...row, createdBy: null }, ME, "Sam"), "", "not known, so nothing is said");
assert.equal(authorLine({ ...row, createdBy: null, editedBy: SAM }, ME, "your partner"), "Your partner changed it");
assert.equal(authorLine({ ...potion, createdBy: null, editedBy: SAM }, ME, "Sam"), "Comes with the app, Sam changed it");

// --- the bag keeps a copy ----------------------------------------------------------------

const copy = { name: "Breakfast in bed", icon: "cup", tint: "butter", action: "Eggs and toast.", covered: true };
const at = "2026-12-27T00:00:00Z";
const bag = parseItems([
  { slug: SLUG, rarity: "common", source: `shop:${SLUG}#0a1b2c3d`, at, qty: 2, custom: copy },
  { slug: SLUG, rarity: "common", source: `shop:${SLUG}#ffffffff`, at, qty: 1, custom: { ...copy, name: "Brunch in bed" } },
  { slug: SLUG, rarity: "common", source: `shop:${SLUG}#eeeeeeee`, at, qty: 5, redeemedAt: at, custom: copy },
  { slug: "potion", rarity: "common", source: "shop:potion", at, redeemedAt: at },
  { slug: "potion", rarity: "common", source: "shop:potion", at, qty: 3 },
  { slug: "potion", rarity: "common", source: "12:00-Potion stop", at },
  { slug: SLUG, rarity: "common", source: `shop:${SLUG}#12345678`, at, custom: "broken" },
  null,
  { slug: 4 },
]);
assert.equal(bag.length, 7, "a malformed row is dropped, the rest of the bag stays");
assert.deepEqual(bag[0].custom, copy);
assert.equal(bag[6].custom, undefined, "a broken copy is ignored rather than crashing the bag");
assert.equal(heldInBag(bag, SLUG), 4, "every stack of the item counts, spent ones don't");
assert.equal(heldInBag(bag, "potion"), 3, "standard items count as before: shop buys only");
assert.equal(heldInBag(bag, "custom-3333"), 0, "a slug that is only the start of another isn't it");

assert.equal(itemLook(bag[3]), null, "standard items still get their look from PokéAPI");
assert.deepEqual(itemLook(bag[0]), { name: "Breakfast in bed", spriteUrl: artDataUri("cup", "butter"), flavorText: null });
assert.equal(itemLook(bag[1])?.name, "Brunch in bed", "two stacks of one item each keep their own name");

const now = { [SLUG]: { ...row, action: "Cereal.", covered: false, hidden: true } };
const inBag = withBagCopy(now, bag[0]);
assert.deepEqual(
  resolveAction(SLUG, inBag),
  { action: "Eggs and toast.", spicy: true },
  "the bag shows the promise that was bought, and its cover, not today's",
);
assert.equal(inBag?.[SLUG].hidden, true, "but hidden is today's, so the copy is on hold");
assert.deepEqual(resolveAction(SLUG, withBagCopy({}, bag[0]))?.action, "Eggs and toast.", "a deleted item can still be used");
assert.equal(withBagCopy({}, bag[0])?.[SLUG].hidden, false, "and isn't on hold");
assert.equal(resolveAction(SLUG, withBagCopy(null, bag[0]))?.action, "Eggs and toast.", "also before the shop has loaded");
assert.equal(withBagCopy(now, bag[4]), now, "a standard item reads the shop's own row");
assert.equal(resolveAction(SLUG, now)?.spicy, false);
assert.equal(resolveAction(SLUG, { [SLUG]: { ...row, covered: true } })?.spicy, true, "covered plays the part spicy plays for built-in items");

// --- PokéAPI is never asked about them ---------------------------------------------------------

const realFetch = globalThis.fetch;
globalThis.fetch = (() => assert.fail("a custom slug must not be sent to PokéAPI")) as typeof fetch;
const unknown = await fetchItemDetails(SLUG);
globalThis.fetch = realFetch;
assert.ok(!unknown.name.includes("custom-"), "a slug is never shown as a name");

// --- the app and the database agree -------------------------------------------------------------------

const read = (file: string) => readFileSync(file, "utf8");
const config = read("src/utils/itemShopConfig.ts");
for (const column of ["name", "icon", "tint", "covered", "created_by", "edited_by"]) {
  assert.match(config, new RegExp(`ITEM_COLUMNS =[^;]*\\b${column}\\b`), `loadItemShop reads ${column}`);
}
assert.ok(config.includes("sql/per-couple-shop/2026-12-27-per-couple-shop.sql"), "the missing-column hint names the file to run");
assert.doesNotMatch(config, /owner_id/, "whose shop it is is decided by the database, never sent");
assert.doesNotMatch(
  config.slice(config.indexOf("export const createCustomItem"), config.indexOf(".single()")),
  /slug:|created_by:|edited_by:/,
  "slug and author come from the database",
);

const gate = read("src/SiteGate.tsx");
assert.match(gate, /path="\/our-shop" element=\{<PageWrapper><OurShopPage \/><\/PageWrapper>\}/, "the page has a route");
const bagTab = read("src/components/BagTab.tsx");
assert.ok(bagTab.includes("withBagCopy("), "the bag reads the copy that was bought");
assert.ok(read("src/components/ShopTab.tsx").includes("heldInBag(items, slug)"), "the shop counts every stack");

// A covered promise has to be readable before buying. The Bag's Teasing switch
// can't do it: it only shows once the bag holds a covered item.
const dialogSource = readFileSync("src/components/ShopDetailDialog.tsx", "utf8");
const shopTabSource = readFileSync("src/components/ShopTab.tsx", "utf8");
assert.match(dialogSource, /onClick=\{onReveal\}[\s\S]{0,400}Covered\. Tap to read/, "the shop dialog can uncover a promise");
assert.match(shopTabSource, /onReveal=\{openOurs \?/, "and offers it on the couple's own items");

// The database checks the same limits and pictures. If one side moves alone, a
// save fails with a message nobody can act on.
const migration = readFileSync("sql/per-couple-shop/2026-12-27-per-couple-shop.sql", "utf8");
const listed = (column: string) =>
  [...(migration.match(new RegExp(`and ${column} in \\(([^)]*)\\)`))?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
assert.deepEqual(listed("icon"), [...CUSTOM_ICONS], "the database accepts exactly the pictures the form offers");
assert.deepEqual(listed("tint"), [...CUSTOM_TINTS], "and exactly the colours");
assert.ok(migration.includes(`char_length(name) between 1 and ${MAX_NAME}`), "same longest name");
assert.ok(migration.includes(`char_length(action) between 1 and ${MAX_ACTION}`), "same longest promise");
assert.ok(migration.includes(`price <= ${MAX_NUMBER}`), "same highest price");

console.log("customItems.check: all good");
