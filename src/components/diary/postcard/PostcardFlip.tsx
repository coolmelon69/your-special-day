import { useState } from "react";
import { RotateCw } from "lucide-react";
import type { PostcardDesign } from "@/types/postcard";
import { cn } from "@/lib/utils";
import PostcardFace from "./PostcardFace";
import type { CardWords } from "./PostcardFace";

interface PostcardFlipProps {
  design: PostcardDesign;
  words: CardWords;
  onFit?: (cut: boolean) => void;
  /** Start on the writing side. */
  startOnBack?: boolean;
}

const SHADOW = "absolute inset-0 shadow-[0_12px_26px_-12px_hsl(272_40%_20%/0.5),0_0_0_1px_hsl(272_20%_40%/0.12)] [backface-visibility:hidden]";

/**
 * A card you can turn over, by tapping it or the button under it.
 *
 * The faces are hidden from screen readers. They hold the same words twice
 * over, cut to fit, so whoever renders this also provides the entry as text.
 */
const PostcardFlip = ({ design, words, onFit, startOnBack = false }: PostcardFlipProps) => {
  const [back, setBack] = useState(startOnBack);
  const turn = () => setBack((b) => !b);

  return (
    <div className={cn("mx-auto w-full", design.height > design.width && "max-w-[300px]")}>
      <button
        type="button"
        data-testid="postcard"
        data-design={design.key}
        data-side={back ? "back" : "front"}
        onClick={turn}
        aria-label={`${design.name} card, ${back ? "writing" : "picture"} side. Turn it over`}
        className="block w-full rounded-md [perspective:1400px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        <span
          aria-hidden
          className={cn(
            "relative block w-full transition-transform duration-700 [transform-style:preserve-3d] motion-reduce:transition-none",
            back && "[transform:rotateY(180deg)]"
          )}
          style={{ aspectRatio: `${design.width} / ${design.height}` }}
        >
          <PostcardFace design={design} side="front" words={words} className={SHADOW} />
          <PostcardFace design={design} side="back" words={words} onFit={onFit} className={cn(SHADOW, "[transform:rotateY(180deg)]")} />
        </span>
      </button>
      <div className="mt-3 text-center">
        <button
          type="button"
          onClick={turn}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-4 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground transition-gentle hover:border-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RotateCw className="h-4 w-4" aria-hidden />
          Turn it over
        </button>
      </div>
    </div>
  );
};

export default PostcardFlip;
