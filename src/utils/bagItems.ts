/**
 * What's in the bag (`profiles.items`), read and counted.
 *
 * Pure, so customItems.check.ts can run it under plain node. Loading and
 * spending are in profile.ts.
 */
import type { ItemShopConfig } from "@/utils/itemShopConfig";
import type { ItemDetails, Rarity } from "@/utils/pokeItems";
import { artDataUri, iconOf, tintOf, type CustomIcon, type CustomTint } from "./customItemArt.ts";
import { itemSourceFor } from "./itemShop.ts";

/** What a couple's own item looked like, and promised, on the day it was bought. */
export interface CustomCopy {
  name: string;
  icon: CustomIcon;
  tint: CustomTint;
  action: string;
  covered: boolean;
}

export interface OwnedItem {
  slug: string;
  rarity: Rarity;
  /** The checkpoint key it dropped from — also the uniqueness key for payouts.
   *  A shop buy is "shop:{slug}", and a couple's own item adds "#" and a short
   *  code for its wording, so an edited item starts a new stack. */
  source: string;
  /** ISO timestamp, set server-side by `record_drop`. */
  at: string;
  /** How many are in the stack. Absent on everything written before the quantity
   *  migration, which reads as one — use `qtyOf` rather than reading it raw. */
  qty?: number;
  /** ISO timestamp the last one was cashed in, set by `redeem_item`. Absent on
   *  everything written before that migration, which reads as unspent. A stamped
   *  entry is a spent one: kept so rare-drop XP survives, hidden from the bag. */
  redeemedAt?: string | null;
  /** Only on a couple's own items. The bag shows this, not the shop's row, so
   *  editing or deleting the item never changes what somebody already bought. */
  custom?: CustomCopy;
}

/** Stack size, defaulting the pre-quantity rows to the one copy they represent. */
export const qtyOf = (item: OwnedItem): number => (item.redeemedAt ? 0 : (item.qty ?? 1));

const parseCopy = (raw: unknown): CustomCopy | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const copy = raw as Record<string, unknown>;
  if (typeof copy.name !== "string" || typeof copy.action !== "string") return undefined;
  return {
    name: copy.name,
    icon: iconOf(copy.icon),
    tint: tintOf(copy.tint),
    action: copy.action,
    covered: copy.covered === true,
  };
};

/** Tolerant read of the `items` jsonb: a malformed row must not blank the bag. */
export const parseItems = (raw: unknown): OwnedItem[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (entry): entry is OwnedItem =>
        !!entry &&
        typeof entry === "object" &&
        typeof (entry as OwnedItem).slug === "string" &&
        typeof (entry as OwnedItem).source === "string",
    )
    .map((entry) => ("custom" in entry ? { ...entry, custom: parseCopy(entry.custom) } : entry));
};

/** Unspent copies of a shop item, across every stack of it. */
export const heldInBag = (items: OwnedItem[], slug: string): number => {
  const source = itemSourceFor(slug);
  return items
    .filter((item) => item.source === source || item.source.startsWith(`${source}#`))
    .reduce((n, item) => n + qtyOf(item), 0);
};

/** Name and picture off the bought copy. Null for a standard item, whose look
 *  comes from PokéAPI. */
export const itemLook = (item: OwnedItem): ItemDetails | null =>
  item.custom
    ? { name: item.custom.name, spriteUrl: artDataUri(item.custom.icon, item.custom.tint), flavorText: null }
    : null;

/** The shop's rows with the bought copy's promise laid over its own item, for
 *  `resolveAction`. Whether it's hidden stays the shop's to say. */
export const withBagCopy = (config: ItemShopConfig | null, item: OwnedItem | null): ItemShopConfig | null => {
  if (!item?.custom) return config;
  const row = config?.[item.slug] ?? { slug: item.slug, price: 0, stock: null, action: null, hidden: false };
  const { action, covered } = item.custom;
  return { ...config, [item.slug]: { ...row, action, covered } };
};
