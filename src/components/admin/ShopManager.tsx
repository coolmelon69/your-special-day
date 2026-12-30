/**
 * The shop: the door, the shelf and the coin rewards.
 *
 * Three things per item: what it costs, how many are left, and the real-life
 * promise it's redeemed for. The slug list itself isn't editable here: the shop
 * can only render the 36 items the client knows about, so adding one is a code
 * change and a migration, not a form.
 *
 * Each item saves on its own. A single Save over 36 items would make every
 * price a pending change until the whole page was right.
 */
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import PokeCoin from "@/components/PokeCoin";
import CoinRewardsCard from "@/components/admin/CoinRewardsCard";
import ActionMenu from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { actionItems, type ListItem } from "@/components/admin/kit/ItemList";
import { BigSwitch, Empty, Field, GroupLabel, Loading, SectionHead, SectionTabs } from "@/components/admin/kit/Parts";
import { toastUndo } from "@/components/admin/kit/toastUndo";
import { inputCls } from "@/components/admin/kit/styles";
import { rowActions, sameDraft, type RowActionId } from "@/utils/adminItems";
import { ITEM_SHOP_POOL, SHELF_ORDER, tierOf, type ShelfTier } from "@/utils/itemShop";
import { actionFor } from "@/utils/itemActions";
import {
  loadItemShop,
  loadShopOpen,
  saveItemShopRow,
  saveShopOpen,
  type ItemShopConfig,
  type SaveShopResult,
} from "@/utils/itemShopConfig";
import { fetchItemDetails, type ItemDetails } from "@/utils/pokeItems";
import { cn } from "@/lib/utils";

const TIER_LABEL: Record<ShelfTier, string> = {
  pocket: "Pocket money",
  saving: "Worth saving for",
  prime: "The good stuff",
};

/** What a shelf's price band opens, so the pricing decision carries its
 *  consequence: moving an item across a boundary re-gates it. */
const TIER_NOTE: Record<ShelfTier, string> = {
  pocket: "Under 9 coins, open from level 1.",
  saving: "9 to 16 coins, opens at level 2.",
  prime: "17 coins and up, opens at level 3.",
};

/** The editable fields as text, because "no stock limit" is an empty box and a
 *  half-typed price is a string. Parsed on save, never on keystroke. */
interface Draft {
  price: string;
  stock: string;
  action: string;
}

interface Row {
  slug: string;
  name: string;
  price: number;
  stock: number | null;
  action: string | null;
  /** Pulled from sale: gone from the shop, and refused if she still holds one.
   *  Not a draft field — the switch writes on the spot. */
  hidden: boolean;
  /** The promise from `itemActions.ts`, shown as the placeholder so clearing the
   *  box visibly falls back to it rather than to nothing. */
  fallbackAction: string;
  detail: ItemDetails | undefined;
}

const draftOf = (row: Row): Draft => ({
  price: String(row.price),
  stock: row.stock === null ? "" : String(row.stock),
  action: row.action ?? "",
});

/** "oran-berry" as "Oran Berry". */
const titled = (name: string) => name.replace(/-/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());

const explain = (result: Exclude<SaveShopResult, "ok">, what: string) => {
  if (result === "no-table")
    toast.error("The shop tables aren't up to date. Run the latest file in sql/ in Supabase, then try again.");
  else if (result === "forbidden")
    toast.error("Your shop opens for changes once you've made an invite code, under Partner and coins.");
  else toast.error(`Couldn't ${what}. Please try again.`);
};

const Shelf = () => {
  const { leave } = useAdminTools();
  const [config, setConfig] = useState<ItemShopConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState<Record<string, ItemDetails>>({});
  const [query, setQuery] = useState("");
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ price: "", stock: "", action: "" });
  const [saving, setSaving] = useState(false);
  const patch = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  useEffect(() => {
    let cancelled = false;
    loadItemShop().then((loaded) => {
      if (cancelled) return;
      setConfig(loaded);
      setLoading(false);
    });
    fetchAllDetails().then((entries) => {
      if (!cancelled) setDetails(entries);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const all: Row[] = useMemo(
    () =>
      ITEM_SHOP_POOL.map((item) => {
        const live = config?.[item.slug];
        return {
          slug: item.slug,
          name: titled(details[item.slug]?.name ?? item.slug),
          price: live?.price ?? item.price,
          stock: live?.stock ?? null,
          action: live?.action ?? null,
          hidden: live?.hidden ?? false,
          fallbackAction: actionFor(item.slug)?.action ?? "",
          detail: details[item.slug],
        };
      }).sort((a, b) => a.price - b.price || a.slug.localeCompare(b.slug)),
    [config, details],
  );
  const needle = query.trim().toLowerCase();
  const rows = needle ? all.filter((row) => row.name.toLowerCase().includes(needle) || row.slug.includes(needle)) : all;
  const shown = all.find((row) => row.slug === openSlug) ?? null;
  const nextRow = shown ? rows[rows.indexOf(shown) + 1] ?? null : null;

  const show = (row: Row | null) => {
    setOpenSlug(row?.slug ?? null);
    if (row) setDraft(draftOf(row));
  };

  const put = (row: Row, values: Pick<Row, "price" | "stock" | "action" | "hidden">) => {
    const { price, stock, action, hidden } = values;
    setConfig((current) => ({ ...(current ?? {}), [row.slug]: { slug: row.slug, price, stock, action, hidden } }));
    return { price, stock, action, hidden };
  };

  /** Take an item off sale, or put it back. Written on the spot, with an undo.
   *  Whatever is half typed on its panel stays: the saved values go up. */
  const setHidden = async (row: Row, hidden: boolean, undoing = false) => {
    // Optimistic, so the item greys out under the thumb that hid it.
    const result = await saveItemShopRow(row.slug, put(row, { ...row, hidden }));
    if (result !== "ok") {
      put(row, row);
      explain(result, hidden ? "hide that item" : "show that item");
    } else if (!undoing) {
      toastUndo(hidden ? `${row.name} is off sale` : `${row.name} is for sale again`, () => void setHidden({ ...row, hidden }, !hidden, true));
    }
  };

  const handleSave = async (next: boolean) => {
    if (!shown) return;
    const price = Number(draft.price);
    const stock = draft.stock.trim() === "" ? null : Number(draft.stock);
    if (!Number.isInteger(price) || price < 1) {
      toast.error("A price is a whole number of coins, 1 or more.");
      return;
    }
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
      toast.error("Stock is a whole number, or empty for unlimited.");
      return;
    }
    setSaving(true);
    const values = { price, stock, action: draft.action.trim() || null, hidden: shown.hidden };
    const result = await saveItemShopRow(shown.slug, values);
    setSaving(false);
    if (result !== "ok") {
      if (result === "no-table") setConfig(null);
      explain(result, "save that item");
      return;
    }
    put(shown, values);
    toast.success("Saved. The shop is showing this now.");
    show(next ? nextRow : null);
  };

  const actionsFor = (row: Row) => rowActions("item", { index: 0, count: rows.length, hidden: row.hidden });
  const handleAction = (slug: string, action: RowActionId) => {
    const row = all.find((r) => r.slug === slug);
    if (row && (action === "hide" || action === "show")) void setHidden(row, action === "hide");
  };

  if (loading) return <Loading>Reading the shelf…</Loading>;

  return (
    <div>
      {!config && (
        <div className="mt-3">
          <Empty>
            Couldn't read the shelf, so these are the built-in prices and saving may not stick. If this is the first time, run
            sql/2026-08-16-item-shop-config.sql in Supabase.
          </Empty>
        </div>
      )}
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find an item"
          aria-label="Find an item"
          className={cn(inputCls, "pl-10")}
        />
      </div>

      {rows.length === 0 ? (
        <div className="mt-4">
          <Empty>Nothing on the shelf matches “{query.trim()}”.</Empty>
        </div>
      ) : (
        SHELF_ORDER.map((tier) => {
          const shelf = rows.filter((row) => tierOf(row.price) === tier);
          if (shelf.length === 0) return null;
          return (
            <section key={tier}>
              <GroupLabel note={TIER_NOTE[tier]}>{TIER_LABEL[tier]}</GroupLabel>
              <ItemList
                label={TIER_LABEL[tier]}
                items={shelf.map(
                  (row): ListItem => ({
                    id: row.slug,
                    title: row.name,
                    hidden: row.hidden,
                    picture: row.detail?.spriteUrl ? (
                      <img src={row.detail.spriteUrl} alt="" width={36} height={36} style={{ imageRendering: "pixelated" }} />
                    ) : null,
                    facts: [
                      row.stock === 0 ? "Sold out" : row.stock === null ? !row.hidden && "Always in stock" : `${row.stock} left`,
                      row.action && "Your own promise",
                    ],
                    value: (
                      <span className="inline-flex items-center gap-1.5 font-mono text-foreground">
                        <PokeCoin size={16} />
                        {row.price}
                      </span>
                    ),
                    actions: actionsFor(row),
                  }),
                )}
                selectedId={openSlug}
                onOpen={(slug) => slug !== openSlug && void leave(() => show(all.find((r) => r.slug === slug) ?? null))}
                onAction={handleAction}
              />
            </section>
          );
        })
      )}

      <EditPanel
        open={shown !== null}
        title={shown?.name ?? ""}
        description="Change this item, then save"
        onClose={() => show(null)}
        menu={
          shown && (
            <ActionMenu
              title={shown.name}
              items={actionItems(actionsFor(shown).filter((a) => a.id !== "edit"))}
              onPick={(action) => handleAction(shown.slug, action as RowActionId)}
            />
          )
        }
        form={{
          unsaved: shown !== null && !sameDraft(draft, draftOf(shown)),
          saving,
          onSave: (next) => void handleSave(next),
          onDiscard: () => shown && setDraft(draftOf(shown)),
          hasNext: nextRow !== null,
        }}
      >
        {shown?.hidden && <p className="rounded-xl bg-muted/60 px-4 py-3 text-[15px] text-foreground">Off sale. A coupon your partner already has for it can't be spent either.</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price in coins" htmlFor="item-price">
            <input
              id="item-price"
              type="number"
              min={1}
              inputMode="numeric"
              className={inputCls}
              value={draft.price}
              onChange={(e) => patch({ price: e.target.value })}
              required
            />
          </Field>
          <Field label="Stock" htmlFor="item-stock">
            <input
              id="item-stock"
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={draft.stock}
              onChange={(e) => patch({ stock: e.target.value })}
              placeholder="No limit"
            />
          </Field>
        </div>
        {Number(draft.price) >= 1 && (
          <p className="!mt-2 text-sm text-muted-foreground">
            {TIER_LABEL[tierOf(Number(draft.price))]}. {TIER_NOTE[tierOf(Number(draft.price))]}
          </p>
        )}
        <Field label="What your partner gets for it" htmlFor="item-action" hint="Leave it empty to use the built-in promise shown in grey.">
          <textarea
            id="item-action"
            rows={3}
            className={inputCls}
            value={draft.action}
            placeholder={shown?.fallbackAction}
            onChange={(e) => patch({ action: e.target.value })}
          />
        </Field>
      </EditPanel>
    </div>
  );
};

const ShopManager = () => {
  /** The whole-shop switch. Optimistic while it saves, reverted if refused. */
  const [shopOpen, setShopOpen] = useState(true);
  const [togglingShop, setTogglingShop] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadShopOpen().then((open) => {
      if (!cancelled) setShopOpen(open);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Shut the shop, or open it. Takes the tab off the nav for everyone. */
  const handleToggleShop = async (next: boolean) => {
    setTogglingShop(true);
    setShopOpen(next);
    const result = await saveShopOpen(next);
    if (result !== "ok") {
      setShopOpen(!next);
      explain(result, next ? "open the shop" : "close the shop");
    }
    setTogglingShop(false);
  };

  return (
    <div>
      <SectionHead
        title="Shop"
        sub={
          shopOpen
            ? "This shop belongs to you and your partner. Other couples have their own."
            : "The Shop tab is gone from the menu and nothing can be bought. The bag keeps what your partner already has."
        }
        side={
          <label htmlFor="shop-open" className="flex min-h-11 shrink-0 items-center gap-2.5 text-[15px] font-medium text-foreground">
            {shopOpen ? "Open" : "Closed"}
            <BigSwitch id="shop-open" checked={shopOpen} disabled={togglingShop} onCheckedChange={(next) => void handleToggleShop(next)} aria-label="Shop open" />
          </label>
        }
      />
      <SectionTabs
        label="Shop"
        tabs={[
          { id: "shelf", label: "Shelf", body: <Shelf /> },
          { id: "coins", label: "Coin rewards", body: <CoinRewardsCard /> },
        ]}
      />
    </div>
  );
};

/** Sprites and proper names for the whole catalogue. `fetchItemDetails` caches
 *  by slug, so this is one network pass for the panel's lifetime. */
const fetchAllDetails = async (): Promise<Record<string, ItemDetails>> => {
  const entries = await Promise.all(
    ITEM_SHOP_POOL.map((item) => fetchItemDetails(item.slug).then((d) => [item.slug, d] as const)),
  );
  return Object.fromEntries(entries);
};

export default ShopManager;
