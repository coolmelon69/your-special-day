/**
 * Turning a photo of a real postcard into a flat picture of it. Pure numbers in
 * and out, no canvas, so `postcardPhoto.check.ts` can photograph a made-up card
 * at an angle and compare. The photo itself becomes the card, which is why it
 * matches exactly and costs nothing to run.
 */
import type { Box, Corners, Point, PostcardLayout } from "../types/postcard.ts";

/** Longest edge of a flattened card. Sharp on a phone, light to download. */
const MAX_CARD_EDGE = 1600;

/** Where the four dots start on a fresh photo. */
export const START_CORNERS: Corners = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Whether the four dots go round a real, uncrossed area worth cropping to. */
export const cornersValid = (c: Corners): boolean => {
  let area = 0;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4], r = c[(i + 2) % 4];
    const turn = Math.sign((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]));
    if (turn === 0 || (sign !== 0 && turn !== sign)) return false;
    sign = turn;
    area += p[0] * q[1] - q[0] * p[1];
  }
  // A mirrored order would flip the writing, and a sliver would be a blur.
  return sign > 0 && Math.abs(area) / 2 > 0.01;
};

/** A quarter turn: what was the left edge becomes the top. */
export const turnCorners = (c: Corners): Corners => [c[3], c[0], c[1], c[2]];

const toPixels = (c: Corners, w: number, h: number): Point[] => c.map(([x, y]) => [x * w, y * h]);

/** The flat card's size, from how long its edges are in the photo. */
export const flattenedSize = (c: Corners, photoW: number, photoH: number): { width: number; height: number } => {
  const p = toPixels(c, photoW, photoH);
  const len = (i: number, j: number) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
  const w = (len(0, 1) + len(3, 2)) / 2;
  const h = (len(0, 3) + len(1, 2)) / 2;
  const k = Math.min(1, MAX_CARD_EDGE / Math.max(w, h));
  return { width: Math.max(40, Math.round(w * k)), height: Math.max(40, Math.round(h * k)) };
};

/** Coefficients that send a point on the flat card to its place in the photo. */
const squareToQuad = ([a, b, c, d]: Point[]) => {
  const x1 = b[0] - c[0], x2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0];
  const y1 = b[1] - c[1], y2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
  const n = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / n;
  const h = (x1 * sy - sx * y1) / n;
  return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h];
};

/**
 * Flatten: for every pixel of the flat card, look up where it sits in the photo
 * and blend the four pixels around it. `data` is RGBA, as canvas gives it.
 */
export const flattenPixels = (data: Uint8ClampedArray, photoW: number, photoH: number, corners: Corners) => {
  const { width, height } = flattenedSize(corners, photoW, photoH);
  const m = squareToQuad(toPixels(corners, photoW, photoH));
  const out = new Uint8ClampedArray(width * height * 4);
  let i = 0;
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    for (let col = 0; col < width; col++, i += 4) {
      const u = (col + 0.5) / width;
      const z = m[6] * u + m[7] * v + 1;
      const x = clamp((m[0] * u + m[1] * v + m[2]) / z - 0.5, 0, photoW - 1.001);
      const y = clamp((m[3] * u + m[4] * v + m[5]) / z - 0.5, 0, photoH - 1.001);
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      const j = (y0 * photoW + x0) * 4, k = j + photoW * 4;
      for (let c = 0; c < 3; c++) {
        out[i + c] =
          (data[j + c] * (1 - fx) + data[j + 4 + c] * fx) * (1 - fy) +
          (data[k + c] * (1 - fx) + data[k + 4 + c] * fx) * fy;
      }
      out[i + 3] = 255;
    }
  }
  return { width, height, data: out };
};

/** The paper's colour around a box: the middle value along its edges, so a few
 *  strokes of old ink crossing the edge don't count. */
export const paperColour = (data: Uint8ClampedArray, w: number, h: number, box: Box): string => {
  const seen: number[][] = [[], [], []];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    for (const [u, v] of [[t, 0], [t, 1], [0, t], [1, t]]) {
      const x = clamp(Math.floor(((box[0] + box[2] * u) / 100) * w), 0, w - 1);
      const y = clamp(Math.floor(((box[1] + box[3] * v) / 100) * h), 0, h - 1);
      for (let c = 0; c < 3; c++) seen[c].push(data[(y * w + x) * 4 + c]);
    }
  }
  return `rgb(${seen.map((s) => s.sort((a, b) => a - b)[s.length >> 1]).join(",")})`;
};

// ---------------------------------------------------------------------------
// Placing the words
// ---------------------------------------------------------------------------

export const moveBox = ([x, y, w, h]: Box, dx: number, dy: number): Box => [
  clamp(x + dx, 0, 100 - w), clamp(y + dy, 0, 100 - h), w, h,
];

export const resizeBox = ([x, y, w, h]: Box, dx: number, dy: number): Box => [
  x, y, clamp(w + dx, 12, 100 - x), clamp(h + dy, 6, 100 - y),
];

/** A sensible start for a fresh writing side: message left, names right, like
 *  most postcards. Stacked when the card is tall. */
export const defaultBoxes = (width: number, height: number): PostcardLayout["boxes"] =>
  width >= height
    ? { message: [6, 12, 52, 76], to: [65, 50, 29, 20], date: [65, 70, 29, 10] }
    : { message: [9, 10, 82, 64], to: [9, 78, 60, 12] };

/** Where a box appears when it is switched on. */
export const FRESH_BOX: Record<"message" | "to" | "date" | "photo", Box> = {
  message: [10, 14, 50, 60], to: [62, 50, 30, 20], date: [62, 72, 30, 10], photo: [62, 8, 30, 30],
};

/** Where one side's picture goes on a card shaped by the other. Nearly the same
 *  shape is hand wobble on the corners, so it fills. A tall picture on a wide
 *  card is shown whole, in the middle. */
export const containRect = (w: number, h: number, cardW: number, cardH: number) => {
  const off = (w / h) / (cardW / cardH);
  if (off > 0.88 && off < 1.14) return { x: 0, y: 0, width: cardW, height: cardH };
  const k = Math.min(cardW / w, cardH / h);
  const width = Math.round(w * k), height = Math.round(h * k);
  return { x: Math.round((cardW - width) / 2), y: Math.round((cardH - height) / 2), width, height };
};
