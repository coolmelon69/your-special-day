import { useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import PostcardFace, { boxStyle } from "@/components/diary/postcard/PostcardFace";
import type { CardWords } from "@/components/diary/postcard/PostcardFace";
import { BOX_NAMES, FONTS, INKS, PLACEABLE, buildPhotoDesign } from "@/utils/postcardDesigns";
import { FRESH_BOX, moveBox, paperColour, resizeBox } from "@/utils/postcardPhoto";
import type { Box, BoxKey, PostcardFont, PostcardLayout } from "@/types/postcard";
import { cn } from "@/lib/utils";
import type { FlatSide } from "./photo";
import { nudge, startDrag } from "./drag";

const labelCls = "mb-2 block text-xs font-medium text-muted-foreground";
const chipCls = (on: boolean) =>
  cn(
    "min-h-[44px] rounded-full border px-4 text-sm transition-gentle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    on ? "border-rose bg-rose/10 text-rose" : "border-border bg-card text-muted-foreground hover:text-foreground"
  );

interface WordPlacerProps {
  side: FlatSide;
  layout: PostcardLayout;
  onChange: (layout: PostcardLayout) => void;
  words: CardWords;
}

/** The flat writing side with the boxes on it: drag to move, pull the corner to
 *  resize. The card underneath is the real one, so what you see is what's sent. */
const WordPlacer = ({ side, layout, onChange, words }: WordPlacerProps) => {
  const frame = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<BoxKey>("message");
  const { boxes, cover } = layout;
  const keys = PLACEABLE.filter((k) => boxes[k]);

  /** Change a box. Its cover follows, since the paper isn't one colour all over. */
  const setBox = (key: BoxKey, box: Box) =>
    onChange({
      ...layout,
      boxes: { ...boxes, [key]: box },
      cover: cover[key] ? { ...cover, [key]: paperColour(side.data, side.width, side.height, box) } : cover,
    });

  const toggleBox = (key: BoxKey) => {
    if (key === "message") return;
    const nextBoxes = { ...boxes };
    const nextCover = { ...cover };
    if (nextBoxes[key]) {
      delete nextBoxes[key];
      delete nextCover[key];
      setPicked("message");
    } else {
      nextBoxes[key] = [...FRESH_BOX[key as keyof typeof FRESH_BOX]] as Box;
      setPicked(key);
    }
    onChange({ ...layout, boxes: nextBoxes, cover: nextCover });
  };

  const toggleCover = (on: boolean) => {
    const next = { ...cover };
    if (on) next[picked] = paperColour(side.data, side.width, side.height, boxes[picked]!);
    else delete next[picked];
    onChange({ ...layout, cover: next });
  };

  const design = buildPhotoDesign(
    { key: "new", name: "New card", width: side.width, height: side.height, shared: false, mine: true, retired: false },
    { front: null, back: side.url },
    layout
  );
  const active = boxes[picked];

  return (
    <div className="space-y-6">
      <div ref={frame} className="relative select-none shadow-lg">
        <PostcardFace design={design} side="back" words={words} />
        {keys.map((key) => {
          const box = boxes[key]!;
          return (
            <button
              key={key}
              type="button"
              data-testid={`postcard-box-${key}`}
              aria-label={`${BOX_NAMES[key]} box. Arrow keys move it`}
              aria-pressed={key === picked}
              className={cn(
                "absolute cursor-move touch-none border-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                key === picked ? "border-rose" : "border-dashed border-primary/60",
                key === "photo" && !words.photo && "bg-muted/80"
              )}
              style={boxStyle(box)}
              onPointerDown={(e) =>
                startDrag(e, frame.current, {
                  onStart: () => setPicked(key),
                  onMove: (dx, dy) => setBox(key, moveBox(box, dx, dy)),
                })
              }
              onKeyDown={(e) => {
                const by = nudge(e.key);
                if (!by) return;
                e.preventDefault();
                setPicked(key);
                setBox(key, moveBox(box, by[0], by[1]));
              }}
            >
              {key === "photo" && !words.photo && <span className="grid h-full place-items-center text-xs text-muted-foreground">Their photo</span>}
            </button>
          );
        })}
        {active && (
          <button
            type="button"
            data-testid="postcard-resize"
            aria-label={`Resize the ${BOX_NAMES[picked].toLowerCase()} box with the arrow keys`}
            className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize touch-none place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ left: `${active[0] + active[2]}%`, top: `${active[1] + active[3]}%` }}
            onPointerDown={(e) => startDrag(e, frame.current, { onMove: (dx, dy) => setBox(picked, resizeBox(active, dx, dy)) })}
            onKeyDown={(e) => {
              const by = nudge(e.key);
              if (!by) return;
              e.preventDefault();
              setBox(picked, resizeBox(active, by[0], by[1]));
            }}
          >
            <span className="h-4 w-4 rounded border-2 border-white bg-rose shadow" />
          </button>
        )}
      </div>

      <div>
        <span className={labelCls}>On the card</span>
        <div className="flex flex-wrap gap-2">
          {PLACEABLE.map((key) => (
            <button key={key} type="button" aria-pressed={!!boxes[key]} disabled={key === "message"} onClick={() => toggleBox(key)} className={chipCls(!!boxes[key])}>
              {BOX_NAMES[key]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={labelCls}>Lettering</span>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FONTS) as PostcardFont[]).map((font) => (
            <button key={font} type="button" aria-pressed={layout.font === font} onClick={() => onChange({ ...layout, font })} className={chipCls(layout.font === font)} style={{ fontFamily: FONTS[font].family }}>
              {FONTS[font].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={labelCls}>Ink</span>
        <div className="flex flex-wrap gap-3">
          {INKS.map((ink) => (
            <button
              key={ink.value}
              type="button"
              aria-label={`${ink.label} ink`}
              aria-pressed={layout.ink === ink.value}
              onClick={() => onChange({ ...layout, ink: ink.value })}
              className={cn(
                "h-11 w-11 rounded-full border-4 border-white ring-1 ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                layout.ink === ink.value && "ring-[3px] ring-rose"
              )}
              style={{ background: ink.value }}
            />
          ))}
        </div>
      </div>

      <label className="flex min-h-[44px] items-center justify-between gap-4 border-t border-border pt-4">
        <span className="text-sm text-foreground">
          Cover what's printed under this box
          <span className="block text-xs text-muted-foreground">{BOX_NAMES[picked]} box, for a card with old writing on it</span>
        </span>
        <Switch data-testid="postcard-cover" checked={!!cover[picked]} onCheckedChange={toggleCover} aria-label="Cover what's printed under this box" />
      </label>
    </div>
  );
};

export default WordPlacer;
