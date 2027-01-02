import { useState } from "react";
import { Link } from "react-router-dom";
import PokeCoin from "@/components/PokeCoin";
import { GIFTS, coinsShort, type GiftKey, type GiftKind } from "@/utils/gifts";
import { GIFT_ART } from "@/utils/giftArt";
import { cn } from "@/lib/utils";
import { GiftPicture } from "./GiftPicture";

const LABEL = "font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground";

interface GiftPickerProps {
  value: GiftKey | null;
  onChange: (key: GiftKey | null) => void;
  /** Null until the balance has been read. */
  coins: number | null;
  isLinked: boolean;
}

/** The gifts on offer while a new page is being written. */
const GiftPicker = ({ value, onChange, coins, isLinked }: GiftPickerProps) => {
  const [note, setNote] = useState<string | null>(null);

  if (!isLinked) {
    return (
      <div data-testid="gift-picker">
        <p className={LABEL}>Add a gift (optional)</p>
        <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
          <Link to="/trainer-card" className="tap-44 font-semibold text-rose underline underline-offset-4">
            Link your partner to send a gift
          </Link>
          . This page saves either way.
        </p>
      </div>
    );
  }

  const choose = (gift: GiftKind, short: number) => {
    if (short > 0) {
      setNote(`${gift.one} takes ${short} more ${short === 1 ? "coin" : "coins"}. You earn them at your stops, and for the first page you write each day.`);
      return;
    }
    setNote(null);
    onChange(gift.key);
  };

  return (
    <div data-testid="gift-picker">
      <div className="flex max-w-lg items-center justify-between gap-3">
        <p className={LABEL}>Add a gift (optional)</p>
        {coins !== null && (
          <span className="inline-flex shrink-0 items-center gap-1.5 font-sans text-sm font-semibold tabular-nums text-foreground">
            <PokeCoin size={16} />
            You have {coins}
          </span>
        )}
      </div>

      <div role="group" aria-label="Gifts" className="mt-2 grid max-w-lg grid-cols-4 gap-1 min-[375px]:gap-1.5">
        {GIFTS.map((gift) => {
          const short = coins === null ? 0 : coinsShort(coins, gift.price);
          const on = value === gift.key;
          return (
            <button
              key={gift.key}
              type="button"
              data-testid={`gift-pick-${gift.key}`}
              aria-label={`${gift.name}, ${gift.price} coins${short > 0 ? `, ${short} more needed` : ""}`}
              aria-pressed={on}
              // Not `disabled`: a tap still says how many coins are missing.
              aria-disabled={short > 0}
              onClick={() => choose(gift, short)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 pb-1.5 text-center min-[375px]:px-1 min-[375px]:pt-1 font-sans text-xs leading-tight transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-rose bg-card font-semibold text-rose-deep" : "border-transparent text-foreground",
              )}
            >
              <span className={cn("block w-full rounded-lg p-1", short > 0 && "opacity-50 grayscale")} style={{ background: GIFT_ART[gift.key].plate }}>
                <GiftPicture gift={gift.key} className="w-full" />
              </span>
              <span className={cn("max-[374px]:tracking-tighter", short > 0 && "text-muted-foreground")}>{gift.name}</span>
              <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-foreground">
                {short > 0 ? (
                  `${short} more`
                ) : (
                  <>
                    <PokeCoin size={13} />
                    {gift.price}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <p data-testid="gift-note" aria-live="polite" className={cn("font-sans text-sm leading-relaxed text-muted-foreground", note && "mt-2")}>
        {note}
      </p>

      {value && (
        <button
          type="button"
          data-testid="gift-none"
          onClick={() => onChange(null)}
          className="flex min-h-[44px] items-center font-sans text-sm text-muted-foreground underline underline-offset-4 transition-gentle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Send it without a gift
        </button>
      )}
    </div>
  );
};

/** What the gift costs, on the step where the page is sent. */
export const GiftReceipt = ({ gift, coins }: { gift: GiftKind; coins: number | null }) => {
  const row = "flex items-center justify-between gap-3 border-b border-border py-2.5 font-sans text-[15px]";
  const sum = "inline-flex items-center gap-1.5 font-semibold tabular-nums";
  return (
    <div data-testid="gift-receipt" className="max-w-lg">
      <div className="flex items-end gap-4">
        <GiftPicture gift={null} className="w-20 shrink-0" />
        <p className="pb-2 font-sans text-sm leading-relaxed text-muted-foreground">It arrives wrapped, and your partner opens it to find out what it is.</p>
      </div>
      <div className="mt-3 border-t border-border">
        <p className={row}>
          {gift.name}
          <span className={sum}>
            <PokeCoin size={16} />
            {gift.price}
          </span>
        </p>
        {coins !== null && (
          <p className={row}>
            Coins left after this
            <span className={sum}>
              <PokeCoin size={16} />
              {Math.max(0, coins - gift.price)}
            </span>
          </p>
        )}
      </div>
      <p className="mt-3 font-sans text-sm leading-relaxed text-muted-foreground">If you delete the page before it's opened, your coins come back.</p>
    </div>
  );
};

export default GiftPicker;
