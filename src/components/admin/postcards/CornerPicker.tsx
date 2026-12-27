import { useEffect, useRef, useState } from "react";
import type { Corners, Point } from "@/types/postcard";
import type { OpenedPhoto } from "./photo";
import { nudge, startDrag } from "./drag";

const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface CornerPickerProps {
  photo: OpenedPhoto;
  corners: Corners;
  onChange: (corners: Corners) => void;
}

/** The photo with four dots to drag onto the card's corners, and a magnifier
 *  while one is held, because a fingertip covers exactly the spot that matters. */
const CornerPicker = ({ photo, corners, onChange }: CornerPickerProps) => {
  const frame = useRef<HTMLDivElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [held, setHeld] = useState<number | null>(null);

  useEffect(() => {
    const ctx = held === null ? null : loupe.current?.getContext("2d");
    if (!ctx || held === null) return;
    const { canvas } = photo;
    const [x, y] = corners[held];
    const r = canvas.width * 0.07;
    ctx.fillStyle = "#1b1030";
    ctx.fillRect(0, 0, 224, 224);
    ctx.drawImage(canvas, x * canvas.width - r, y * canvas.height - r, 2 * r, 2 * r, 0, 0, 224, 224);
    ctx.strokeStyle = "#ff3d8b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(112, 84);
    ctx.lineTo(112, 140);
    ctx.moveTo(84, 112);
    ctx.lineTo(140, 112);
    ctx.stroke();
  }, [held, corners, photo]);

  const put = (i: number, p: Point) => {
    const next = [...corners] as Corners;
    next[i] = [clamp01(p[0]), clamp01(p[1])];
    onChange(next);
  };

  const outline = `M${corners.map(([x, y]) => `${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}`).join("L")}z`;
  const at = held === null ? null : corners[held];

  return (
    <div ref={frame} className="relative select-none">
      <img src={photo.url} alt="Your photo of the card" draggable={false} className="pointer-events-none block w-full rounded-lg" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
        <path d={`M0 0H100V100H0z${outline}`} fill="#1b1030" fillOpacity={0.5} fillRule="evenodd" />
        <path d={outline} fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      {corners.map((corner, i) => (
        <button
          key={NAMES[i]}
          type="button"
          data-testid={`postcard-corner-${i}`}
          aria-label={`${NAMES[i]} corner. Arrow keys nudge it`}
          className="absolute grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ left: `${corner[0] * 100}%`, top: `${corner[1] * 100}%` }}
          onPointerDown={(e) =>
            startDrag(e, frame.current, {
              onStart: () => setHeld(i),
              onMove: (dx, dy) => put(i, [corner[0] + dx / 100, corner[1] + dy / 100]),
              onEnd: () => setHeld(null),
            })
          }
          onKeyDown={(e) => {
            const by = nudge(e.key);
            if (!by) return;
            e.preventDefault();
            put(i, [corner[0] + by[0] * 0.004, corner[1] + by[1] * 0.004]);
          }}
        >
          <span className="h-6 w-6 rounded-full border-[3px] border-white bg-rose/60 shadow-lg" />
        </button>
      ))}
      {at && (
        <canvas
          ref={loupe}
          width={224}
          height={224}
          aria-hidden
          className="pointer-events-none absolute h-28 w-28 rounded-full border-[3px] border-white shadow-xl"
          // Whichever corner of the photo the finger isn't in.
          style={{ [at[1] < 0.5 ? "bottom" : "top"]: 8, [at[0] < 0.5 ? "right" : "left"]: 8 }}
        />
      )}
    </div>
  );
};

export default CornerPicker;
