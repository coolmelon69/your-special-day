/**
 * The admin-editable half of the shop shelf.
 *
 * `itemShop.ts` still owns which slugs exist and what they cost by default;
 * this file reads the overrides the admin panel writes into the `item_shop`
 * table (sql/2026-08-16-item-shop-config.sql) and hands them back as a map.
 * The items a couple makes for itself live in the same table, with a slug that
 * starts "custom-" and a name.
 *
 * Every couple has its own shop (sql/per-couple-shop/). Nothing here names the
 * couple: row level security narrows each read and write to the signed-in
 * person's own shop, so a query can't reach anyone else's by mistake.
 *
 * Everything here is display truth only. `buy_item` reads the same table itself
 * inside the transaction that charges the coins, so a tab holding a stale price
 * pays the current one — it never gets to send a number of its own.
 */
import { supabase } from "@/utils/supabaseClient";
import type { ItemPatch } from "@/utils/customItems";

export interface ItemShopRow {
  slug: string;
  price: number;
  /** How many are left to sell. `null` is unlimited — the seeded state. `0` is
   *  sold out. This is the shelf's supply, not anything in anyone's bag. */
  stock: number | null;
  /** Overrides the promise in `itemActions.ts`. `null` uses the built-in one. */
  action: string | null;
  /** Pulled from sale. Not the same as sold out: `stock: 0` is an empty shelf
   *  the trainer is meant to see, `hidden` is an item that isn't being sold at
   *  all — gone from the shop and refused by `buy_item` and `redeem_item`
   *  alike (sql/2026-08-25-shop-visibility.sql). */
  hidden: boolean;
  // The rest is only filled in for an item the couple made, apart from
  // `editedBy`, which any item can have.
  name?: string | null;
  icon?: string | null;
  tint?: string | null;
  /** Covered until tapped, like a `spicy` built-in promise. */
  covered?: boolean;
  /** Account ids, set by the database. Null when it isn't known. */
  createdBy?: string | null;
  editedBy?: string | null;
}

/** Missing table. Postgrest's code for "I have never heard of this relation",
 *  which is what a Supabase project sees until the migration is run. */
const NO_TABLE = "PGRST205";
const MIGRATION_HINT =
  "item_shop table doesn't exist yet. Run sql/2026-08-16-item-shop-config.sql in Supabase.";

/** Missing column, i.e. the table is there but a later migration wasn't run.
 *  Postgrest reports an unknown column, not an unknown table. */
const NO_COLUMN = "42703";
const COLUMN_HINT =
  "item_shop is missing a column. Run sql/per-couple-shop/2026-12-27-per-couple-shop.sql in Supabase.";
const SETTINGS_HINT =
  "shop_settings table doesn't exist yet. Run sql/2026-08-25-shop-visibility.sql in Supabase.";

export type ItemShopConfig = Record<string, ItemShopRow>;

const ITEM_COLUMNS =
  "slug, price, stock, action, hidden, name, icon, tint, covered, created_by, edited_by";

const toRow = (row: Record<string, unknown>): ItemShopRow => ({
  slug: row.slug as string,
  price: row.price as number,
  stock: (row.stock ?? null) as number | null,
  action: (row.action ?? null) as string | null,
  hidden: (row.hidden ?? false) as boolean,
  name: (row.name ?? null) as string | null,
  icon: (row.icon ?? null) as string | null,
  tint: (row.tint ?? null) as string | null,
  covered: (row.covered ?? false) as boolean,
  createdBy: (row.created_by ?? null) as string | null,
  editedBy: (row.edited_by ?? null) as string | null,
});

/**
 * Every editable row, keyed by slug.
 *
 * Returns `null` — not `{}` — when the table isn't there, so the shop can tell
 * "nothing is overridden" apart from "this database hasn't been migrated" and
 * the admin panel can say which. Any other failure is also null: falling back
 * to the prices compiled into the client is always safe, because the database
 * is the one charging.
 */
export const loadItemShop = async (): Promise<ItemShopConfig | null> => {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("item_shop")
      .select(ITEM_COLUMNS);

    if (error) {
      if (error.code === NO_TABLE) console.warn(MIGRATION_HINT);
      else if (error.code === NO_COLUMN) console.warn(COLUMN_HINT);
      else console.error("Error loading item shop config:", error);
      return null;
    }

    return Object.fromEntries((data ?? []).map((row) => [row.slug as string, toRow(row)]));
  } catch (error) {
    console.error("Error loading item shop config:", error);
    return null;
  }
};

/** Why a save didn't happen, in the three cases that need different words. */
export type SaveShopResult = "ok" | "no-table" | "forbidden" | "error";

/**
 * Write one row. Update, never upsert, so a typo'd slug fails rather than
 * quietly adding an item nothing can render. Send only what should change.
 *
 * `stock: null` means unlimited and is a real value — the caller sends it
 * deliberately when the admin clears the field.
 */
export const saveItemShopRow = async (
  slug: string,
  patch: ItemPatch,
): Promise<SaveShopResult> => {
  if (!supabase) return "error";

  try {
    const { data, error } = await supabase
      .from("item_shop")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("slug", slug)
      .select("slug");

    if (error) {
      if (error.code === NO_TABLE) {
        console.warn(MIGRATION_HINT);
        return "no-table";
      }
      // Same words to the admin as a missing table: some file in sql/ hasn't
      // been run, and the fix is to run it.
      if (error.code === NO_COLUMN) {
        console.warn(COLUMN_HINT);
        return "no-table";
      }
      console.error("Error saving item shop row:", error);
      return "error";
    }

    // RLS refusing an update is not an error — it matches no rows and returns an
    // empty set. That's someone with no couple, looking at the standard shop.
    return data && data.length > 0 ? "ok" : "forbidden";
  } catch (error) {
    console.error("Error saving item shop row:", error);
    return "error";
  }
};

/** "full" is the database's limit on how many items one couple can make. */
export type CreateItemResult = { row: ItemShopRow } | { failed: "full" | "forbidden" | "error" };

/** Add an item to the couple's own shop. The database gives it its slug and
 *  notes who made it, so neither is sent. */
export const createCustomItem = async (
  item: Required<Omit<ItemPatch, "hidden">>,
): Promise<CreateItemResult> => {
  if (!supabase) return { failed: "error" };

  try {
    const { data, error } = await supabase
      .from("item_shop")
      .insert(item)
      .select(ITEM_COLUMNS)
      .single();

    if (error || !data) {
      if (/shop is full/i.test(error?.message ?? "")) return { failed: "full" };
      console.error("Error creating item:", error);
      // 42501 is row level security: no shop of their own to add it to.
      return { failed: error?.code === "42501" ? "forbidden" : "error" };
    }
    return { row: toRow(data) };
  } catch (error) {
    console.error("Error creating item:", error);
    return { failed: "error" };
  }
};

/** Delete an item the couple made. The database refuses it for a standard one.
 *  Copies in a bag carry their own wording and can still be used. */
export const deleteCustomItem = async (slug: string): Promise<"ok" | "forbidden" | "error"> => {
  if (!supabase) return "error";

  try {
    const { data, error } = await supabase
      .from("item_shop")
      .delete()
      .eq("slug", slug)
      .select("slug");

    if (error) {
      console.error("Error deleting item:", error);
      return "error";
    }
    return data && data.length > 0 ? "ok" : "forbidden";
  } catch (error) {
    console.error("Error deleting item:", error);
    return "error";
  }
};

/** Whether this account has a shop to edit, and what to call the other half.
 *  Null when the answer didn't arrive, which isn't the same as no. */
export const loadShopAccess = async (): Promise<{ canEdit: boolean; partner: string } | null> => {
  if (!supabase) return null;

  try {
    const [owner, partner] = await Promise.all([
      supabase.rpc("my_shop_owner"),
      supabase.rpc("my_partner_name"),
    ]);
    if (owner.error) {
      console.error("Error checking whose shop this is:", owner.error);
      return null;
    }
    const name = typeof partner.data === "string" ? partner.data.trim() : "";
    return { canEdit: !!owner.data, partner: name || "your partner" };
  } catch (error) {
    console.error("Error checking whose shop this is:", error);
    return null;
  }
};

/**
 * Is the shop open at all? `false` takes the whole tab off the nav and off
 * /trainer-card — the bag stays, because what she owns is hers.
 *
 * Defaults to open on every failure, including a database that hasn't run
 * sql/2026-08-25-shop-visibility.sql. A read that didn't answer must never be
 * the thing that shuts the shop: `buy_item` re-reads this flag itself, so an
 * optimistic client can only ever show a door the database then refuses.
 */
export const loadShopOpen = async (): Promise<boolean> => {
  if (!supabase) return true;

  try {
    const { data, error } = await supabase
      .from("shop_settings")
      .select("open")
      .eq("id", "shop")
      .maybeSingle(); // signed out there is no row, and .single() makes that a 406

    if (error) {
      if (error.code === NO_TABLE) console.warn(SETTINGS_HINT);
      else console.error("Error loading shop settings:", error);
      return true;
    }

    return data?.open ?? true;
  } catch (error) {
    console.error("Error loading shop settings:", error);
    return true;
  }
};

/** Open or shut the whole shop. Same three failure words as a row save. */
export const saveShopOpen = async (open: boolean): Promise<SaveShopResult> => {
  if (!supabase) return "error";

  try {
    const { data, error } = await supabase
      .from("shop_settings")
      .update({ open, updated_at: new Date().toISOString() })
      .eq("id", "shop")
      .select("id");

    if (error) {
      if (error.code === NO_TABLE) {
        console.warn(SETTINGS_HINT);
        return "no-table";
      }
      console.error("Error saving shop settings:", error);
      return "error";
    }

    return data && data.length > 0 ? "ok" : "forbidden";
  } catch (error) {
    console.error("Error saving shop settings:", error);
    return "error";
  }
};
