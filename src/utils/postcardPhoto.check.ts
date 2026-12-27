/**
 * Test cases for turning a photo of a real card into a flat design.
 * Written BEFORE the code.
 *
 *   node src/utils/postcardPhoto.check.ts
 *
 * "Copy the design exactly" is the ask, so the main case photographs a made-up
 * card at an angle, flattens it, and compares the two.
 */
import assert from "node:assert/strict";
import {
  START_CORNERS, containRect, cornersValid, defaultBoxes, flattenPixels, flattenedSize, moveBox, paperColour, resizeBox, turnCorners,
} from "./postcardPhoto.ts";
import type { Box, Corners } from "../types/postcard.ts";

const W = 600, H = 500;
/** The real card: four coloured quarters, 3:2. */
const card = (u: number, v: number): [number, number, number] =>
  u < 0.5 ? (v < 0.5 ? [220, 40, 40] : [40, 160, 60]) : v < 0.5 ? [40, 70, 200] : [240, 200, 40];

/** Photograph it at an angle on a dark table: for each pixel, find the card point under it. */
const shoot = (c: Corners): Uint8ClampedArray => {
  const p = c.map(([x, y]) => [x * W, y * H]);
  const out = new Uint8ClampedArray(W * H * 4).fill(30);
  // Projective map card -> photo, solved from the four corners by elimination.
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]], A: number[][] = [];
  uv.forEach(([u, v], i) => { const [x, y] = p[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]); });
  for (let i = 0; i < 8; i++) {
    let m = i; for (let r = i; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let k = i; k < 9; k++) A[r][k] -= f * A[i][k]; }
  }
  const [a, b, d, e, f, g, h, k] = A.map((r, i) => r[8] / r[i]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Solve the 2x2 system for (u, v) under this pixel.
    const m11 = a - h * x, m12 = b - k * x, m21 = e - h * y, m22 = f - k * y, r1 = x - d, r2 = y - g;
    const det = m11 * m22 - m12 * m21, u = (r1 * m22 - m12 * r2) / det, v = (m11 * r2 - m21 * r1) / det;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) { const i = (y * W + x) * 4, q = card(u, v); out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2]; out[i + 3] = 255; }
  }
  return out;
};
const TILTED: Corners = [[0.13, 0.24], [0.85, 0.17], [0.9, 0.74], [0.09, 0.8]];

const cases: Array<[string, () => void]> = [
  ["a card shot at an angle comes back flat, with everything where it was", () => {
    const { width, height, data } = flattenPixels(shoot(TILTED), W, H, TILTED);
    let worst = 0;
    for (const u of [0.05, 0.2, 0.35, 0.45, 0.55, 0.7, 0.85, 0.95]) for (const v of [0.05, 0.2, 0.4, 0.6, 0.8, 0.95]) {
      const i = (Math.floor(v * height) * width + Math.floor(u * width)) * 4, want = card(u, v);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(data[i + c] - want[c]));
    }
    assert.ok(worst <= 3, `off by ${worst}`);
  }],
  ["none of the table is left in the picture", () => {
    const { width, height, data } = flattenPixels(shoot(TILTED), W, H, TILTED);
    let dark = 0; for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) if (data[(y * width + x) * 4] + data[(y * width + x) * 4 + 1] + data[(y * width + x) * 4 + 2] < 150) dark++;
    assert.equal(dark, 0);
  }],
  ["a straight-on crop keeps its shape", () => {
    const s = flattenedSize([[0.1, 0.1], [0.9, 0.1], [0.9, 0.74], [0.1, 0.74]], 1500, 1250);
    assert.ok(Math.abs(s.width / s.height - 1.5) < 0.01);
  }],
  ["a big photo is kept to a sensible size, a small one isn't blown up", () => {
    const big = flattenedSize(START_CORNERS, 6000, 4000), small = flattenedSize(START_CORNERS, 300, 200);
    assert.ok(Math.max(big.width, big.height) <= 1600); assert.ok(small.width <= 300);
  }],
  ["the starting corners are usable as they are", () => assert.equal(cornersValid(START_CORNERS), true)],
  ["crossed corners are caught", () => {
    assert.equal(cornersValid([[0.9, 0.1], [0.1, 0.1], [0.9, 0.9], [0.1, 0.9]]), false);
    assert.equal(cornersValid([[0.1, 0.1], [0.9, 0.9], [0.9, 0.1], [0.1, 0.9]]), false);
  }],
  ["corners bunched on one spot are caught", () => {
    assert.equal(cornersValid([[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]), false);
    assert.equal(cornersValid([[0.5, 0.5], [0.52, 0.5], [0.52, 0.52], [0.5, 0.52]]), false);
  }],
  ["turning goes a quarter each time and comes back after four", () => {
    let c: Corners = TILTED; const s0 = flattenedSize(c, W, H); c = turnCorners(c); const s1 = flattenedSize(c, W, H);
    assert.ok((s0.width > s0.height) !== (s1.width > s1.height));
    c = turnCorners(turnCorners(turnCorners(c))); assert.deepEqual(c, TILTED);
    assert.equal(cornersValid(turnCorners(TILTED)), true);
  }],
  ["a box can't be dragged off the card", () => {
    assert.deepEqual(moveBox([10, 10, 40, 40], 500, -500), [60, 0, 40, 40]);
  }],
  ["a box can't be shrunk to nothing or pulled past the edge", () => {
    const tiny = resizeBox([10, 10, 40, 40], -500, -500); assert.ok(tiny[2] >= 12 && tiny[3] >= 6);
    assert.deepEqual(resizeBox([10, 10, 40, 40], 500, 500), [10, 10, 90, 90]);
  }],
  ["the first boxes stay on the card, wide or tall", () => {
    for (const [w, h] of [[900, 600], [600, 900], [500, 500]]) for (const b of Object.values(defaultBoxes(w, h)) as Box[])
      assert.ok(b[0] + b[2] <= 100 && b[1] + b[3] <= 100);
  }],
  ["a tall picture side on a wide card is shown whole, not stretched", () => {
    assert.deepEqual(containRect(600, 900, 900, 600), { x: 250, y: 0, width: 400, height: 600 });
  }],
  ["two sides cropped a hair differently just fill the card", () => {
    assert.deepEqual(containRect(900, 585, 900, 600), { x: 0, y: 0, width: 900, height: 600 });
  }],
  ["covering old writing uses the paper's colour, not the ink's", () => {
    const w = 100, h = 100, d = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let i = 0; i < w * h; i++) { d[i * 4] = 250; d[i * 4 + 1] = 240; d[i * 4 + 2] = 220; }
    for (let y = 40; y < 60; y++) for (let x = 0; x < 100; x += 3) d.set([20, 20, 60, 255], (y * w + x) * 4); // scribble
    assert.equal(paperColour(d, w, h, [20, 20, 60, 60]), "rgb(250,240,220)");
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try { run(); console.log("pass  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + (e as Error).message.split("\n").slice(0, 4).join(" ")); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
if (failed) process.exit(1);
