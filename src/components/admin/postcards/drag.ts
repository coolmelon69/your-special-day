import type { PointerEvent } from "react";

interface DragHandlers {
  onStart?: () => void;
  /** How far the pointer has gone since it went down, in % of the frame. */
  onMove: (dx: number, dy: number) => void;
  onEnd?: () => void;
}

/** Drag with a finger or a mouse. `frame` is what distances are measured
 *  against. The pointer is captured, so a fast finger can't outrun the handle. */
export const startDrag = (event: PointerEvent<HTMLElement>, frame: HTMLElement | null, { onStart, onMove, onEnd }: DragHandlers) => {
  if (!frame || event.button > 0) return;
  event.preventDefault();
  event.stopPropagation();
  const el = event.currentTarget;
  const box = frame.getBoundingClientRect();
  const x0 = event.clientX, y0 = event.clientY, id = event.pointerId;
  el.setPointerCapture?.(id);
  el.focus({ preventScroll: true });
  onStart?.();

  const move = (e: globalThis.PointerEvent) => {
    if (e.pointerId === id) onMove(((e.clientX - x0) / box.width) * 100, ((e.clientY - y0) / box.height) * 100);
  };
  const end = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== id) return;
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", end);
    el.removeEventListener("pointercancel", end);
    onEnd?.();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
};

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
/** Which way an arrow key nudges, or null for any other key. */
export const nudge = (key: string): [number, number] | null => ARROWS[key] ?? null;
