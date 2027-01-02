import { motion, useReducedMotion } from "framer-motion";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { giftByKey, type DiaryGift } from "@/utils/gifts";
import { GiftBox, GiftPicture } from "./GiftPicture";

interface GiftOpenedProps {
  /** The gift just opened, or null when there's nothing to show. */
  gift: DiaryGift | null;
  to: string;
  from: string;
  onClose: () => void;
  onShelf: () => void;
}

/** The moment a gift is unwrapped, over the whole screen. */
const GiftOpened = ({ gift, to, from, onClose, onShelf }: GiftOpenedProps) => {
  const still = useReducedMotion();
  const name = giftByKey(gift?.gift)?.one ?? "A gift";
  const day = gift ? new Date(gift.sentAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <Sheet open={!!gift} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        data-testid="gift-opened"
        className="flex h-[100dvh] flex-col gap-0 border-0 bg-rose-light p-0 [&>button]:inline-flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:opacity-100"
      >
        <div className="relative flex min-h-0 flex-1 items-end justify-center overflow-hidden pt-16">
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-16 bg-rose/20" />
          <div className="relative mb-5 flex h-full max-h-[420px] w-full max-w-[300px] flex-col items-center justify-end px-6">
            {gift && (
              <motion.div
                initial={still ? false : { opacity: 0, y: 60, scale: 0.5 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 190, damping: 15, delay: 0.25 }}
                className="relative min-h-0 flex-1"
              >
                <GiftPicture gift={gift.gift} className="h-full max-w-full" />
              </motion.div>
            )}
            {/* Over the gift, so it reads as coming out of the box. */}
            <GiftBox className="relative -mt-[6.5rem] w-full shrink-0" />
          </div>
        </div>
        <div className="shrink-0 bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-center">
          <SheetTitle className="font-serif text-4xl font-bold leading-tight tracking-tight">{name}</SheetTitle>
          <p className="mt-2 font-hand text-[17px] font-medium leading-relaxed text-rose-deep">
            For {to}, from {from}
            <br />
            {day}
          </p>
          <SheetDescription className="mt-2 font-sans text-[15px] text-muted-foreground">It's yours to keep.</SheetDescription>
          <button
            type="button"
            onClick={onShelf}
            className="mx-auto mt-4 flex min-h-[48px] w-full max-w-sm items-center justify-center rounded-[10px] bg-primary px-5 font-mono text-[11px] uppercase tracking-[0.14em] text-primary-foreground transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Put it on the shelf
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default GiftOpened;
