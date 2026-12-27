import { useLayoutEffect, useRef } from "react";
import { POSTCARD_ART } from "@/utils/postcardArt";
import { FONTS, lineSize } from "@/utils/postcardDesigns";
import type { Box, BoxKey, PostcardDesign } from "@/types/postcard";
import { cn } from "@/lib/utils";
import { fitMessage } from "./fitMessage";

/** What gets written on a card. */
export interface CardWords {
  title: string;
  body: string;
  date: string;
  to: string;
  from: string;
  /** Viewable URL of the photo that sits on the card, if it has a spot for one. */
  photo: string | null;
}

interface PostcardFaceProps {
  design: PostcardDesign;
  side: "front" | "back";
  words: CardWords;
  /** Told whether the message had to be cut short. */
  onFit?: (cut: boolean) => void;
  className?: string;
  children?: React.ReactNode;
}

export const boxStyle = (b: Box): React.CSSProperties => ({
  left: `${b[0]}%`,
  top: `${b[1]}%`,
  width: `${b[2]}%`,
  height: `${b[3]}%`,
});

/**
 * One side of a card, at whatever width it is given.
 *
 * Everything on it is sized in `cqw`, hundredths of the card's own width, so
 * the same markup is the picker's thumbnail and the full card, and neither can
 * lay out differently from the other.
 */
const PostcardFace = ({ design, side, words, onFit, className, children }: PostcardFaceProps) => {
  const { art, image, boxes, cover } = design[side];
  const ratio = design.width / design.height;
  const message = useRef<HTMLSpanElement>(null);
  const report = useRef(onFit);
  report.current = onFit;

  useLayoutEffect(() => {
    const el = message.current;
    if (!el) return;
    const fit = () => {
      if (el.clientHeight) report.current?.(fitMessage(el));
    };
    fit();
    // The box has no size until its sheet opens, and the handwriting font is
    // wider than its stand-in, so measure again when either arrives.
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    seen?.observe(el.parentElement ?? el);
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      seen?.disconnect();
    };
  }, [words.title, words.body, design, side]);

  const lines = (key: BoxKey, b: Box, text: string[]) => {
    const longest = text.reduce((a, t) => (t.length > a.length ? t : a), "");
    return (
      <span
        key={key}
        className="absolute flex flex-col overflow-hidden"
        style={{ ...boxStyle(b), background: cover?.[key], fontSize: `${lineSize(b, ratio, text.length, longest)}cqw` }}
      >
        {text.map((t) => (
          <span key={t} className="flex min-h-0 flex-1 items-end">
            <span className="min-w-0 truncate leading-tight">{t}</span>
          </span>
        ))}
      </span>
    );
  };

  return (
    <span
      className={cn("relative block w-full overflow-hidden rounded-md bg-white text-left", className)}
      style={{
        aspectRatio: `${design.width} / ${design.height}`,
        containerType: "inline-size",
        color: design.ink,
        fontFamily: FONTS[design.font].family,
      }}
    >
      {image ? (
        <img src={image} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
      ) : (
        <span
          className="absolute inset-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
          // Constant drawings from postcardArt.ts, never anything typed.
          dangerouslySetInnerHTML={{ __html: POSTCARD_ART[art ?? "stock-front"] ?? "" }}
        />
      )}

      {boxes.photo && words.photo && (
        <img
          src={words.photo}
          alt=""
          draggable={false}
          className="absolute object-cover"
          style={{ ...boxStyle(boxes.photo), borderRadius: "1cqw" }}
        />
      )}
      {boxes.title && (
        <span
          className="absolute grid place-items-center overflow-hidden text-center"
          style={{ ...boxStyle(boxes.title), fontSize: `${words.title.length > 34 ? 5 : 7}cqw`, lineHeight: 1.15 }}
        >
          {words.title}
        </span>
      )}
      {boxes.message && (
        <span
          ref={message}
          className="absolute overflow-hidden whitespace-pre-wrap break-words"
          style={{ ...boxStyle(boxes.message), background: cover?.message, lineHeight: 1.36, WebkitBoxOrient: "vertical" }}
        >
          {words.title && <strong style={{ fontSize: "1.18em", fontWeight: 600 }}>{`${words.title}\n`}</strong>}
          {words.body}
        </span>
      )}
      {boxes.to && lines("to", boxes.to, [`To: ${words.to}`, `From: ${words.from}`])}
      {boxes.date && lines("date", boxes.date, [words.date])}
      {children}
    </span>
  );
};

export default PostcardFace;
