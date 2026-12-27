/**
 * The items a couple makes for its own shop: what the form accepts, what a save
 * sends, and the words around them.
 *
 * Pure on purpose, so customItems.check.ts can run it under plain node. The
 * reads and writes are in itemShopConfig.ts.
 */
import type { ItemShopConfig, ItemShopRow } from "@/utils/itemShopConfig";
import type { CustomIcon, CustomTint } from "./customItemArt.ts";
import { iconOf, tintOf } from "./customItemArt.ts";
import { TIER_LABEL, TIER_MIN_LEVEL, tierOf, type ShelfTier } from "./itemShop.ts";

/** Limits the database also enforces (sql/per-couple-shop/). */
export const MAX_NAME = 28;
export const MAX_ACTION = 140;
export const MAX_NUMBER = 9999;

/** The database makes the slug: "custom-" and a uuid. */
export const isCustomSlug = (slug: string): boolean => slug.startsWith("custom-");

/** Every item the two of them made, cheapest first, hidden ones included. */
export const customItemsIn = (config: ItemShopConfig | null): ItemShopRow[] =>
  Object.values(config ?? {})
    .filter((row) => isCustomSlug(row.slug))
    .sort((a, b) => a.price - b.price || (a.name ?? "").localeCompare(b.name ?? ""));

export const coinsText = (n: number): string => `${n} ${n === 1 ? "coin" : "coins"}`;

/** What each shelf means for a price, in the words the form uses. */
export const TIER_INFO: Record<ShelfTier, { label: string; band: string; opens: string }> = {
  pocket: { label: TIER_LABEL.pocket, band: "Under 9", opens: `open from level ${TIER_MIN_LEVEL.pocket}` },
  saving: { label: TIER_LABEL.saving, band: "9 to 16", opens: `opens at level ${TIER_MIN_LEVEL.saving}` },
  prime: { label: TIER_LABEL.prime, band: "17 and up", opens: `opens at level ${TIER_MIN_LEVEL.prime}` },
};

// ─── the form ───────────────────────────────────────────────────────────────

/** Numbers are text here: a half-typed price is not a number yet. */
export interface ItemDraft {
  name: string;
  action: string;
  price: string;
  icon: CustomIcon;
  tint: CustomTint;
  limited: boolean;
  stock: string;
  covered: boolean;
}

export type DraftField = "name" | "action" | "price" | "stock";

export const emptyDraft = (): ItemDraft => ({
  name: "",
  action: "",
  price: "5",
  icon: "cup",
  tint: "lilac",
  limited: false,
  stock: "1",
  covered: false,
});

/** `action` is the promise as shown, which for a standard item can be the
 *  built-in one the row doesn't hold. */
export const draftFor = (row: ItemShopRow, action: string): ItemDraft => ({
  name: row.name ?? "",
  action,
  price: String(row.price),
  icon: iconOf(row.icon),
  tint: tintOf(row.tint),
  limited: row.stock !== null,
  stock: row.stock === null ? "1" : String(row.stock),
  covered: row.covered ?? false,
});

/** A plain whole number from `min` up to the database's limit, or null. */
export const wholeNumber = (text: string, min: number): number | null => {
  const trimmed = text.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= min && n <= MAX_NUMBER ? n : null;
};

export const errorsOf = (draft: ItemDraft, custom: boolean): Partial<Record<DraftField, string>> => {
  const errors: Partial<Record<DraftField, string>> = {};
  const name = draft.name.trim();
  const action = draft.action.trim();
  if (custom && !name) errors.name = "Give it a name.";
  else if (custom && name.length > MAX_NAME) errors.name = `Keep the name to ${MAX_NAME} characters.`;
  if (!action) errors.action = "Say what the buyer gets.";
  else if (custom && action.length > MAX_ACTION) errors.action = `Keep it to ${MAX_ACTION} characters.`;
  if (wholeNumber(draft.price, 1) === null) {
    errors.price = draft.price.trim() ? `Use a whole number from 1 to ${MAX_NUMBER}.` : "Set a price.";
  }
  if (draft.limited && wholeNumber(draft.stock, 0) === null) {
    errors.stock = draft.stock.trim()
      ? `Use a whole number from 0 to ${MAX_NUMBER}.`
      : "Say how many, or choose No limit.";
  }
  return errors;
};

/** The columns the app may write. The database fills in the slug and who did it. */
export type ItemPatch = Partial<
  Pick<ItemShopRow, "name" | "icon" | "tint" | "covered" | "price" | "stock" | "action" | "hidden">
>;

/** A valid draft as a row. Check `errorsOf` first. */
export const valuesOf = (draft: ItemDraft) => ({
  name: draft.name.trim(),
  icon: draft.icon,
  tint: draft.tint,
  covered: draft.covered,
  price: wholeNumber(draft.price, 1) as number,
  stock: draft.limited ? wholeNumber(draft.stock, 0) : null,
  action: draft.action.trim(),
});

/**
 * Only what was changed in the form. A purchase takes one off the stock and
 * the partner can hide an item while this form is open, and sending the whole
 * row would put the old values back.
 */
export const changesOf = (
  start: ItemDraft,
  draft: ItemDraft,
  custom: boolean,
  builtInAction: string | null,
): ItemPatch => {
  const before = valuesOf(start);
  const after = valuesOf(draft);
  const fields = custom
    ? (["name", "icon", "tint", "covered", "price", "stock", "action"] as const)
    : (["price", "stock", "action"] as const);
  const patch: ItemPatch = Object.fromEntries(
    fields.filter((field) => before[field] !== after[field]).map((field) => [field, after[field]]),
  );
  // Null means "use the built-in promise", so typing it back in clears ours.
  if (!custom && patch.action && patch.action === builtInAction) patch.action = null;
  return patch;
};

// ─── the words ──────────────────────────────────────────────────────────────

export const priceHint = (price: number | null, myLevel: number | null): string => {
  if (price === null) return "Type a price to see which shelf it lands on.";
  const tier = tierOf(price);
  const hint = `${coinsText(price)} puts it on "${TIER_INFO[tier].label}", ${TIER_INFO[tier].opens}.`;
  return myLevel !== null && myLevel < TIER_MIN_LEVEL[tier]
    ? `${hint} You're at level ${myLevel}, so it stays locked for you for now.`
    : hint;
};

/** Under "… is in the shop". The partner's level can't be read from this
 *  account, so it says from which level they can buy, never that they can. */
export const savedText = (row: ItemShopRow, myLevel: number | null, partner: string): string => {
  if (row.hidden) return "It's still hidden. Show it when you want it back in the shop.";
  if (row.stock === 0) return "It shows as sold out until you add more.";
  const needs = TIER_MIN_LEVEL[tierOf(row.price)];
  if (needs <= 1) return `You can both buy it for ${coinsText(row.price)}.`;
  if (myLevel !== null && myLevel >= needs) {
    return `You can buy it for ${coinsText(row.price)}, and ${partner} can from level ${needs}.`;
  }
  return `You can both buy it from level ${needs}.`;
};

export const stockText = (stock: number | null): string =>
  stock === null ? "No limit" : stock === 0 ? "Sold out" : `${stock} left`;

/** "you", or the partner's name. */
export const personName = (id: string, me: string | null, partner: string): string =>
  id === me ? "you" : partner;

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Sam made it, you changed it". Says nothing about what isn't known. */
export const authorLine = (row: ItemShopRow, me: string | null, partner: string): string => {
  const parts: string[] = [];
  if (!isCustomSlug(row.slug)) parts.push("Comes with the app");
  else if (row.createdBy) parts.push(`${personName(row.createdBy, me, partner)} made it`);
  if (row.editedBy && row.editedBy !== row.createdBy) {
    parts.push(`${personName(row.editedBy, me, partner)} changed it`);
  }
  return capital(parts.join(", "));
};

/** The one word on a shelf tile, in the same order of importance as the shop
 *  window's own tiles. `say` is for a screen reader when the text is a shorthand. */
export const tileState = (tile: {
  price: number;
  stock: number | null;
  held: number;
  coins: number;
  locked: boolean;
  gateName: string;
}): { text: string; say?: string; dim?: boolean } => {
  const short = tile.price - tile.coins;
  if (tile.locked) return { text: tile.gateName, say: `locked until ${tile.gateName}`, dim: true };
  if (tile.stock === 0) return { text: "Sold out", dim: true };
  if (tile.held) return { text: `×${tile.held}`, say: `${tile.held} in your bag` };
  if (short > 0) return { text: `${short} more`, say: `${short} more ${short === 1 ? "coin" : "coins"} to go` };
  if (tile.stock !== null && tile.stock <= 3) return { text: `${tile.stock} left` };
  return { text: "View" };
};
