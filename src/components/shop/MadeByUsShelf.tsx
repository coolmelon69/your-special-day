import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Heart, Lock, Pencil, Plus } from "lucide-react";
import CoinPrice from "./CoinPrice";
import ItemPicture from "./ItemPicture";
import { FOCUS, ROSE_INK, SMALL } from "./styles";
import type { OriginRect } from "@/components/ShopDetailDialog";
import { tileState } from "@/utils/customItems";
import type { ItemShopRow } from "@/utils/itemShopConfig";
import { tierOf, type ShelfTier } from "@/utils/itemShop";
import { cn } from "@/lib/utils";

const TIER_TEXT: Record<ShelfTier, string> = {
  pocket: "text-muted-foreground",
  saving: "text-primary",
  prime: ROSE_INK,
};

interface MadeByUsShelfProps {
  /** What's for sale, so nothing hidden. */
  items: ItemShopRow[];
  coins: number;
  heldOf: (slug: string) => number;
  isLocked: (item: ItemShopRow) => boolean;
  gateNameOf: (item: ItemShopRow) => string;
  justBought: string | null;
  onOpen: (slug: string, origin: OriginRect) => void;
}

/** Six tiles with the create tile fill the grid; past that the rest is a tap away. */
const SHOW_AT_FIRST = 6;

/** The couple's own items, on a stall above the shop window. */
const MadeByUsShelf = ({ items, coins, heldOf, isLocked, gateNameOf, justBought, onOpen }: MadeByUsShelfProps) => {
  const reduceMotion = useReducedMotion();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll || items.length <= SHOW_AT_FIRST ? items : items.slice(0, SHOW_AT_FIRST - 1);
  // The create tile takes whatever is left of the last row, so there's never a hole.
  const span = 3 - (shown.length % 3);

  return (
    <section
      aria-labelledby="made-by-us"
      className="overflow-hidden rounded-[26px] border border-border bg-card shadow-[0_18px_40px_-24px_hsl(270_35%_35%_/_0.4)]"
    >
      <div
        aria-hidden
        className="h-3.5"
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, hsl(var(--rose)) 0 11px, hsl(var(--rose-light)) 11px 22px)",
        }}
      />

      <div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-border px-3.5 py-2">
        <h3
          id="made-by-us"
          className="inline-flex min-w-0 items-center gap-2 font-serif text-xl font-semibold leading-none text-foreground"
        >
          <Heart className={cn("h-4 w-4 shrink-0", ROSE_INK)} aria-hidden />
          Made by us
        </h3>
        <Link to="/our-shop" className={SMALL}>
          <Pencil className="h-4 w-4" aria-hidden />
          Edit our shop
        </Link>
      </div>

      <div className="bg-accent/40 p-3">
        <div className="grid grid-cols-3 gap-2">
          {shown.map((item) => {
            const held = heldOf(item.slug);
            const locked = isLocked(item);
            const state = tileState({
              price: item.price,
              stock: item.stock,
              held,
              coins,
              locked,
              gateName: gateNameOf(item),
            });
            return (
              <motion.button
                key={item.slug}
                type="button"
                onClick={(event) => {
                  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
                  onOpen(item.slug, { left, top, width, height });
                }}
                whileHover={reduceMotion ? undefined : { y: -3 }}
                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                className={cn(
                  "relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card p-2 text-center transition-shadow hover:shadow-[0_8px_18px_-12px_hsl(270_35%_45%)]",
                  FOCUS,
                  locked ? "border-dashed border-[hsl(270_15%_74%)]" : held ? "border-rose/60" : "border-border",
                )}
              >
                {justBought === item.slug && !reduceMotion && (
                  <motion.span
                    aria-hidden
                    initial={{ x: "-120%" }}
                    animate={{ x: "120%" }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                    className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 bg-gradient-to-r from-transparent via-rose-light to-transparent"
                  />
                )}
                <ItemPicture item={item} box={60} art={46} dim={state.dim} className="mx-auto" />
                {locked && (
                  <Lock className="absolute right-1.5 top-1.5 h-4 w-4 text-muted-foreground" aria-hidden />
                )}
                <span className="my-1.5 flex min-h-[32px] items-center justify-center font-sans text-xs font-semibold leading-snug text-foreground">
                  <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
                </span>
                <span className="mt-auto flex flex-col items-center gap-px border-t border-border pt-1.5 font-mono text-xs leading-snug text-muted-foreground">
                  <CoinPrice
                    price={item.price}
                    className={state.dim ? undefined : TIER_TEXT[tierOf(item.price)]}
                  />
                  <span aria-hidden={!!state.say} className="max-w-full [overflow-wrap:anywhere]">
                    {state.text}
                  </span>
                  {state.say && <span className="sr-only">{state.say}</span>}
                </span>
              </motion.button>
            );
          })}

          <Link
            to="/our-shop?item=new&from=shop"
            className={cn(
              "flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-primary/50 bg-card/60 p-2.5 text-center font-sans text-[13px] font-semibold leading-tight text-primary transition-colors hover:bg-card",
              FOCUS,
            )}
            style={{ gridColumn: `span ${span} / span ${span}` }}
          >
            <Plus className="h-5 w-5" aria-hidden />
            Create an item
            {span > 1 && (
              <span className="text-xs font-normal text-muted-foreground">
                {items.length ? "Either of you can buy it" : "Nothing made by you two yet"}
              </span>
            )}
          </Link>
        </div>

        {shown.length < items.length && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className={cn("mt-1.5 min-h-[44px] w-full rounded-[10px] font-sans text-sm font-medium text-primary", FOCUS)}
          >
            Show all {items.length}
          </button>
        )}
      </div>
    </section>
  );
};

export default MadeByUsShelf;
