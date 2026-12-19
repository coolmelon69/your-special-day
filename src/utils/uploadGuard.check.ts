/**
 * Self-check for the photo upload guard. No test framework:
 *   node src/utils/uploadGuard.check.ts
 * Node strips the TypeScript types natively.
 *
 * What it pins down (medium issue #2):
 * - Only real photo formats get in: JPEG, PNG, WebP (and HEIC/HEIF from an
 *   iPhone, which the browser re-encodes to JPEG before upload). SVG, GIF,
 *   PDFs and anything else are refused before a byte leaves the phone.
 * - A picked file over MAX_INPUT_BYTES is refused outright.
 * - What actually goes to storage is capped at MAX_UPLOAD_BYTES and must be
 *   a JPEG, PNG or WebP by its own bytes, not just by its label.
 * - Large photos are scaled so the long edge is at most MAX_EDGE.
 */
import assert from "node:assert/strict";
import {
  ACCEPT_IMAGE_TYPES,
  ALLOWED_INPUT_TYPES,
  ALLOWED_UPLOAD_TYPES,
  MAX_EDGE,
  MAX_INPUT_BYTES,
  MAX_UPLOAD_BYTES,
  checkImageFile,
  checkUploadBytes,
  checkUploadDataUrl,
  dataUrlInfo,
  extensionFor,
  fitWithin,
  needsDownscale,
  sniffImageType,
} from "./uploadGuard.ts";

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
};

const MB = 1024 * 1024;

/* ---------- constants ---------- */

test("limits are sane", () => {
  assert.equal(MAX_UPLOAD_BYTES, 5 * MB);
  assert.equal(MAX_INPUT_BYTES, 25 * MB);
  assert.equal(MAX_EDGE, 1920);
  assert.ok(MAX_INPUT_BYTES > MAX_UPLOAD_BYTES);
});

test("upload types are a subset of input types", () => {
  for (const t of ALLOWED_UPLOAD_TYPES) assert.ok(ALLOWED_INPUT_TYPES.includes(t), t);
  assert.deepEqual([...ALLOWED_UPLOAD_TYPES].sort(), ["image/jpeg", "image/png", "image/webp"]);
});

test("accept attribute lists every input type and nothing loose", () => {
  for (const t of ALLOWED_INPUT_TYPES) assert.ok(ACCEPT_IMAGE_TYPES.split(",").includes(t), t);
  assert.ok(!ACCEPT_IMAGE_TYPES.includes("image/*"));
  assert.ok(!ACCEPT_IMAGE_TYPES.includes("svg"));
});

/* ---------- picked files ---------- */

const file = (type: string, size = 2 * MB, name = "photo") => ({ type, size, name });

test("accepts jpeg, png, webp, heic, heif", () => {
  for (const t of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]) {
    assert.deepEqual(checkImageFile(file(t)), { ok: true, type: t }, t);
  }
});

test("type check ignores case", () => {
  assert.equal(checkImageFile(file("IMAGE/JPEG")).ok, true);
});

test("refuses svg (can carry script)", () => {
  const r = checkImageFile(file("image/svg+xml", 1000, "x.svg"));
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.reason, "type");
});

test("refuses gif, pdf, video, html, empty-typed unknowns", () => {
  for (const [t, n] of [
    ["image/gif", "a.gif"],
    ["application/pdf", "a.pdf"],
    ["video/mp4", "a.mp4"],
    ["text/html", "a.html"],
    ["", "a.exe"],
    ["", "noextension"],
  ]) {
    const r = checkImageFile(file(t, 1000, n));
    assert.equal(r.ok, false, `${t} ${n}`);
    assert.equal(r.ok === false && r.reason, "type", `${t} ${n}`);
  }
});

test("empty type falls back to a known extension (some Android pickers)", () => {
  assert.deepEqual(checkImageFile(file("", 1000, "IMG_1.JPG")), { ok: true, type: "image/jpeg" });
  assert.deepEqual(checkImageFile(file("", 1000, "a.jpeg")), { ok: true, type: "image/jpeg" });
  assert.deepEqual(checkImageFile(file("", 1000, "a.png")), { ok: true, type: "image/png" });
  assert.deepEqual(checkImageFile(file("", 1000, "a.webp")), { ok: true, type: "image/webp" });
  assert.deepEqual(checkImageFile(file("", 1000, "IMG.HEIC")), { ok: true, type: "image/heic" });
});

test("a declared type wins over a misleading extension", () => {
  assert.equal(checkImageFile(file("image/svg+xml", 1000, "cute.jpg")).ok, false);
});

test("refuses an empty file", () => {
  const r = checkImageFile(file("image/jpeg", 0));
  assert.equal(r.ok === false && r.reason, "empty");
});

test("refuses a file over the input cap, allows exactly the cap", () => {
  const over = checkImageFile(file("image/jpeg", MAX_INPUT_BYTES + 1));
  assert.equal(over.ok === false && over.reason, "size");
  assert.equal(checkImageFile(file("image/jpeg", MAX_INPUT_BYTES)).ok, true);
});

test("every refusal carries a message a person can read", () => {
  for (const f of [file("image/gif"), file("image/jpeg", 0), file("image/jpeg", MAX_INPUT_BYTES + 1)]) {
    const r = checkImageFile(f);
    assert.equal(r.ok, false);
    assert.ok(r.ok === false && r.message.length > 10);
  }
  const big = checkImageFile(file("image/jpeg", MAX_INPUT_BYTES + 1));
  assert.ok(big.ok === false && big.message.includes("25"));
});

/* ---------- data URLs ---------- */

const b64 = (bytes: number[]) => Buffer.from(Uint8Array.from(bytes)).toString("base64");
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46];
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP_HEAD = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50];

test("dataUrlInfo reads mime and exact decoded size", () => {
  for (const n of [1, 2, 3, 4, 5, 100, 1001]) {
    const bytes = Array.from({ length: n }, (_, i) => i % 256);
    const info = dataUrlInfo(`data:image/jpeg;base64,${b64(bytes)}`);
    assert.deepEqual(info, { mime: "image/jpeg", bytes: n }, `n=${n}`);
  }
});

test("dataUrlInfo returns null for non-base64 or junk", () => {
  assert.equal(dataUrlInfo("https://example.com/a.jpg"), null);
  assert.equal(dataUrlInfo("data:image/svg+xml,<svg/>"), null);
  assert.equal(dataUrlInfo("not a url"), null);
  assert.equal(dataUrlInfo(""), null);
});

test("checkUploadDataUrl accepts a small jpeg/png/webp", () => {
  assert.equal(checkUploadDataUrl(`data:image/jpeg;base64,${b64(JPEG_HEAD)}`).ok, true);
  assert.equal(checkUploadDataUrl(`data:image/png;base64,${b64(PNG_HEAD)}`).ok, true);
  assert.equal(checkUploadDataUrl(`data:image/webp;base64,${b64(WEBP_HEAD)}`).ok, true);
});

test("checkUploadDataUrl refuses svg, gif, heic (must be re-encoded first), junk", () => {
  for (const u of [
    `data:image/svg+xml;base64,${b64([60, 115, 118, 103])}`,
    `data:image/gif;base64,${b64([71, 73, 70])}`,
    `data:image/heic;base64,${b64([0, 0, 0, 0])}`,
    "data:text/html;base64,PGgxPg==",
    "garbage",
  ]) {
    const r = checkUploadDataUrl(u);
    assert.equal(r.ok, false, u.slice(0, 30));
    assert.equal(r.ok === false && r.reason, "type");
  }
});

test("checkUploadDataUrl refuses over the upload cap", () => {
  // Size is computed from base64 length, so a long string of 'A's is enough.
  const chars = Math.ceil(((MAX_UPLOAD_BYTES + 3) * 4) / 3 / 4) * 4;
  const r = checkUploadDataUrl(`data:image/jpeg;base64,${"A".repeat(chars)}`);
  assert.equal(r.ok === false && r.reason, "size");
});

test("needsDownscale: big data URL yes, small no, non-data no", () => {
  const chars = Math.ceil(((MAX_UPLOAD_BYTES + 3) * 4) / 3 / 4) * 4;
  assert.equal(needsDownscale(`data:image/jpeg;base64,${"A".repeat(chars)}`), true);
  assert.equal(needsDownscale(`data:image/jpeg;base64,${b64(JPEG_HEAD)}`), false);
  assert.equal(needsDownscale("https://x/y.jpg"), false);
});

/* ---------- magic bytes ---------- */

test("sniffImageType recognises jpeg, png, webp by bytes", () => {
  assert.equal(sniffImageType(Uint8Array.from(JPEG_HEAD)), "image/jpeg");
  assert.equal(sniffImageType(Uint8Array.from(PNG_HEAD)), "image/png");
  assert.equal(sniffImageType(Uint8Array.from(WEBP_HEAD)), "image/webp");
});

test("sniffImageType returns null for svg text, gif, html, short input", () => {
  const text = (s: string) => new TextEncoder().encode(s);
  assert.equal(sniffImageType(text("<svg xmlns='http://www.w3.org/2000/svg'>")), null);
  assert.equal(sniffImageType(text("GIF89a......")), null);
  assert.equal(sniffImageType(text("<html><script>")), null);
  assert.equal(sniffImageType(Uint8Array.from([0xff, 0xd8])), null);
  assert.equal(sniffImageType(new Uint8Array()), null);
});

test("checkUploadBytes: label must match the bytes", () => {
  assert.deepEqual(checkUploadBytes(Uint8Array.from(JPEG_HEAD), "image/jpeg"), { ok: true, type: "image/jpeg" });
  const lie = checkUploadBytes(new TextEncoder().encode("<svg onload=alert(1)>"), "image/jpeg");
  assert.equal(lie.ok === false && lie.reason, "type");
  const mismatch = checkUploadBytes(Uint8Array.from(PNG_HEAD), "image/jpeg");
  assert.equal(mismatch.ok === false && mismatch.reason, "type");
});

test("checkUploadBytes enforces the upload cap", () => {
  const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
  big.set(JPEG_HEAD);
  const r = checkUploadBytes(big, "image/jpeg");
  assert.equal(r.ok === false && r.reason, "size");
  const exact = new Uint8Array(MAX_UPLOAD_BYTES);
  exact.set(JPEG_HEAD);
  assert.equal(checkUploadBytes(exact, "image/jpeg").ok, true);
});

/* ---------- sizing ---------- */

test("fitWithin keeps small images as they are", () => {
  assert.deepEqual(fitWithin(800, 600, 1920), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(1920, 1080, 1920), { width: 1920, height: 1080 });
});

test("fitWithin scales the long edge down, keeps the ratio, rounds", () => {
  assert.deepEqual(fitWithin(4032, 3024, 1920), { width: 1920, height: 1440 });
  assert.deepEqual(fitWithin(3024, 4032, 1920), { width: 1440, height: 1920 });
  assert.deepEqual(fitWithin(5000, 5000, 1920), { width: 1920, height: 1920 });
  assert.deepEqual(fitWithin(4000, 1, 1920), { width: 1920, height: 1 });
});

test("fitWithin guards against zero or bad sizes", () => {
  assert.deepEqual(fitWithin(0, 0, 1920), { width: 0, height: 0 });
  assert.deepEqual(fitWithin(NaN, 100, 1920), { width: 0, height: 0 });
});

/* ---------- paths ---------- */

test("extensionFor matches the stored content type", () => {
  assert.equal(extensionFor("image/jpeg"), "jpg");
  assert.equal(extensionFor("image/png"), "png");
  assert.equal(extensionFor("image/webp"), "webp");
});

console.log(`uploadGuard: ${passed} checks passed`);
