import { useState } from "react";
import { PLAIN, findDesign, pickerDesigns } from "@/utils/postcardDesigns";
import type { PostcardDesign } from "@/types/postcard";
import { cn } from "@/lib/utils";
import PostcardFace from "./PostcardFace";
import PostcardFlip from "./PostcardFlip";
import type { CardWords } from "./PostcardFace";

/** A little plain page, for the choice that isn't a card. */
const PlainThumb = () => (
  <span aria-hidden className="relative block h-[96px] w-[76px] overflow-hidden rounded-lg border border-rose/40 bg-rose/5 p-3">
    <span className="absolute inset-y-0 left-0 w-[3px] bg-rose" />
    {["w-full", "w-full", "w-3/5"].map((w, i) => (
      <span key={i} className={cn("mb-2 block h-1 rounded-full bg-rose/30", w)} />
    ))}
  </span>
);

/** A card's front, scaled to sit in a box of `w` by `h` px. */
export const CardThumb = ({ design, words, w = 96, h = 100 }: { design: PostcardDesign; words: CardWords; w?: number; h?: number }) => (
  <span aria-hidden className="block shadow-md" style={{ width: Math.min(w, (h * design.width) / design.height) }}>
    <PostcardFace design={design} side="front" words={words} className="rounded" />
  </span>
);

interface PostcardPickerProps {
  /** PLAIN, or a design's key. */
  value: string;
  onChange: (key: string) => void;
  /** The card an entry being rewritten came in, kept on offer. */
  current: string | null;
  photoDesigns: PostcardDesign[];
  hidden: string[];
  words: CardWords;
}

/** The row of cards to pick from, shown while writing and again beside the finished card. */
export const CardChoices = ({ value, onChange, current, photoDesigns, hidden, words }: PostcardPickerProps) => {
  const options = pickerDesigns(photoDesigns, hidden, current);
  const selected = findDesign(value, photoDesigns)?.key ?? PLAIN;

  return (
    <div role="group" aria-label="Card designs" className="-mx-5 flex snap-x gap-3 overflow-x-auto scroll-px-5 px-5 pb-2 pt-1">
      {[null, ...options].map((option) => {
        const key = option?.key ?? PLAIN;
        const on = key === selected;
        return (
          <button
            key={key}
            type="button"
            data-testid={`postcard-pick-${key}`}
            aria-label={`${option?.name ?? "Plain page"} card design`}
            aria-pressed={on}
            onClick={() => onChange(key)}
            className={cn(
              "w-[112px] shrink-0 snap-start rounded-xl border-2 p-1.5 text-center font-sans text-sm leading-tight transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on ? "border-rose bg-rose/10 font-semibold text-rose" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <span className="mb-1.5 grid h-[104px] place-items-center">
              {option ? <CardThumb design={option} words={words} /> : <PlainThumb />}
            </span>
            {option?.name ?? "Plain page"}
          </button>
        );
      })}
    </div>
  );
};

/** The composer's last step: the page as it will arrive, and the cards to pick from. */
const PostcardPicker = ({ value, onChange, current, photoDesigns, hidden, words }: PostcardPickerProps) => {
  const design = findDesign(value, photoDesigns);
  const [cut, setCut] = useState(false);

  return (
    <div className="space-y-6">
      {design ? (
        <div>
          <PostcardFlip key={design.key} design={design} words={words} onFit={setCut} />
          {cut && (
            <p data-testid="postcard-long" className="mt-3 text-center font-sans text-sm leading-relaxed text-muted-foreground">
              This one's long, so the card shows the start. The full page opens under it.
            </p>
          )}
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl border border-rose/40 bg-rose/5 p-5 pl-6">
          <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-rose" />
          {words.title && <p className="font-serif text-2xl font-bold leading-tight tracking-tight">{words.title}</p>}
          <p className="mt-2 line-clamp-6 whitespace-pre-wrap break-words font-sans text-[15px] leading-relaxed text-foreground/90">{words.body}</p>
        </div>
      )}

      <CardChoices value={value} onChange={onChange} current={current} photoDesigns={photoDesigns} hidden={hidden} words={words} />
    </div>
  );
};

export default PostcardPicker;
