import { giftByKey, type DiaryGift } from "@/utils/gifts";
import { GiftPicture } from "./GiftPicture";

/** "21 Dec", with the year when it isn't this one. In the reader's own time zone. */
export const giftDay = (iso: string, always = false): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const year = always || date.getFullYear() !== new Date().getFullYear();
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
};

interface PageGiftProps {
  gift: DiaryGift;
  /** The other one's name. */
  partner: string;
  onOpen: (gift: DiaryGift) => void;
  opening: boolean;
}

/** The gift under a diary page: a parcel to open, or what was in it. */
const PageGift = ({ gift, partner, onOpen, opening }: PageGiftProps) => {
  const wrapped = !gift.mine && !gift.openedAt;
  const name = giftByKey(gift.gift)?.name ?? "A gift";

  return (
    <div data-testid="page-gift" data-wrapped={wrapped ? "true" : "false"} className="mt-4 flex items-center gap-4 border-t border-border pt-4">
      <GiftPicture gift={wrapped ? null : gift.gift} className="w-24 shrink-0" />
      <div className="min-w-0">
        <p className="font-serif text-xl font-bold leading-tight tracking-tight text-foreground">{wrapped ? "A gift came with this" : name}</p>
        <p className="mt-1 font-sans text-sm leading-relaxed text-muted-foreground">
          {wrapped
            ? "Only you can open it."
            : gift.mine
              ? gift.openedAt
                ? `${partner} opened it on ${giftDay(gift.openedAt)}.`
                : `${partner} hasn't opened it yet.`
              : `From ${partner}. You opened it on ${giftDay(gift.openedAt!)}.`}
        </p>
        {wrapped && (
          <button
            type="button"
            onClick={() => onOpen(gift)}
            disabled={opening}
            className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-rose-deep px-5 font-mono text-[11px] uppercase tracking-[0.14em] text-white transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
          >
            {opening ? "Opening…" : "Open it"}
          </button>
        )}
      </div>
    </div>
  );
};

export default PageGift;
