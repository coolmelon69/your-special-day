import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { giftByKey, giftShelf, type DiaryGift, type ShelfSide } from "@/utils/gifts";
import type { DiaryEntry } from "@/types/diary";
import { cn } from "@/lib/utils";
import { GiftPicture } from "./GiftPicture";
import { giftDay } from "./PageGift";

const PER_BOARD = 3;

interface GiftShelfProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gifts: DiaryGift[];
  entries: DiaryEntry[];
  partner: string;
  onOpenGift: (gift: DiaryGift) => void;
  onReadPage: (entryId: string) => void;
}

const nameOf = (gift: DiaryGift): string => (!gift.mine && !gift.openedAt ? "Still wrapped" : (giftByKey(gift.gift)?.name ?? "A gift"));

/** Every gift the two of them have sent, standing on boards. */
const GiftShelf = ({ open, onOpenChange, gifts, entries, partner, onOpenGift, onReadPage }: GiftShelfProps) => {
  const [side, setSide] = useState<ShelfSide>("received");
  const [picked, setPicked] = useState<string | null>(null);

  // Opens on what you were given, or on what you gave when that's all there is.
  const nothingReceived = giftShelf(gifts, "received").length === 0;
  useEffect(() => {
    if (!open) return;
    setSide(nothingReceived ? "given" : "received");
    setPicked(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const list = giftShelf(gifts, side);
  const shown = list.find((g) => g.id === picked) ?? list[0] ?? null;
  const page = shown?.entryId ? (entries.find((e) => e.id === shown.entryId) ?? null) : null;
  const wrapped = !!shown && !shown.mine && !shown.openedAt;
  const boards = Array.from({ length: Math.ceil(list.length / PER_BOARD) }, (_, i) => list.slice(i * PER_BOARD, (i + 1) * PER_BOARD));

  const link = "flex min-h-[44px] items-center font-sans text-[15px] font-semibold text-rose-deep underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-testid="gift-shelf"
        className="flex h-[92dvh] max-h-[92dvh] flex-col gap-0 rounded-t-2xl border-t border-border bg-background p-0 [&>button]:inline-flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:opacity-100"
      >
        <header className="shrink-0 px-5 pb-4 pt-5">
          <SheetTitle className="pr-12 font-serif text-2xl font-bold leading-tight tracking-tight">Gift shelf</SheetTitle>
          <SheetDescription className="sr-only">The gifts you've been given and the ones you gave.</SheetDescription>
          <div role="group" aria-label="Whose gifts" className="mx-auto mt-3 flex max-w-2xl overflow-hidden rounded-[10px] border border-border bg-card">
            {(["received", "given"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={side === s}
                onClick={() => {
                  setSide(s);
                  setPicked(null);
                }}
                className={cn(
                  "min-h-[44px] min-w-0 flex-1 truncate px-3 font-sans text-sm transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  side === s ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {s === "received" ? `From ${partner}` : "From you"}
              </button>
            ))}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto bg-lilac/40 px-3 pb-6">
          <div className="mx-auto max-w-2xl">
            {list.length === 0 && (
              <p className="px-6 py-14 text-center font-sans text-[15px] leading-relaxed text-muted-foreground">
                {side === "received" ? `Nothing from ${partner} yet.` : "You haven't sent one yet. Add a gift the next time you write a page."}
              </p>
            )}
            {boards.map((board, i) => (
              <div key={i} className="mt-5 grid grid-cols-3 items-end border-b-[13px] border-lilac shadow-[0_9px_9px_-7px_hsl(264_34%_26%/0.4)]">
                {board.map((gift) => (
                  <button
                    key={gift.id}
                    type="button"
                    data-testid="shelf-gift"
                    aria-label={`${nameOf(gift)}, ${giftDay(gift.sentAt)}`}
                    aria-pressed={gift.id === shown?.id}
                    onClick={() => setPicked(gift.id)}
                    className={cn(
                      "flex min-w-0 items-end justify-center rounded-t-[10px] px-1.5 pt-2 transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      gift.id === shown?.id && "bg-card",
                    )}
                  >
                    <GiftPicture gift={!gift.mine && !gift.openedAt ? null : gift.gift} className="w-full max-w-[104px]" />
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

        {shown && (
          <div aria-live="polite" className="shrink-0 border-t border-border bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
            <div className="mx-auto max-w-2xl">
              <p className="font-serif text-2xl font-bold leading-tight tracking-tight">{nameOf(shown)}</p>
              <p className="mt-1 break-words font-sans text-sm leading-relaxed text-muted-foreground">
                {shown.mine ? `To ${partner}` : `From ${partner}`}, {giftDay(shown.sentAt, true)}.
                {page?.title ? ` Came with “${page.title}”.` : ""}
                {!shown.entryId ? " Its page has been torn out." : ""}
                {shown.mine && !shown.openedAt ? " Not opened yet." : ""}
              </p>
              {wrapped ? (
                <button type="button" className={link} onClick={() => onOpenGift(shown)}>
                  Open it
                </button>
              ) : page ? (
                <button type="button" className={link} onClick={() => onReadPage(page.id)}>
                  Read that page
                </button>
              ) : null}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default GiftShelf;
