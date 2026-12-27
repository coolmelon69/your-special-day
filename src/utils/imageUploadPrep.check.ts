/**
 * Self-check for the last step before storage. No test framework:
 *   node src/utils/imageUploadPrep.check.ts
 * Covers prepareDataUrlForUpload paths that need no canvas: a small image
 * passes through as a checked Blob, and a lying label is refused. The canvas
 * downscale itself needs a browser and is covered by the manual cases in
 * docs/secure-photo-uploads.md.
 */
import assert from "node:assert/strict";
import { prepareDataUrlForUpload } from "./imageUploadPrep.ts";
import { MAX_UPLOAD_BYTES } from "./uploadGuard.ts";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    passed++;
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
};

const b64 = (bytes: number[] | Uint8Array) => Buffer.from(Uint8Array.from(bytes)).toString("base64");
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];

await test("small jpeg becomes a jpeg Blob with the same bytes", async () => {
  const r = await prepareDataUrlForUpload(`data:image/jpeg;base64,${b64(JPEG)}`);
  assert.equal(r.ok, true);
  if (r.ok !== true) return;
  assert.equal(r.type, "image/jpeg");
  assert.equal(r.blob.type, "image/jpeg");
  assert.deepEqual([...new Uint8Array(await r.blob.arrayBuffer())], JPEG);
});

await test("small png keeps its type", async () => {
  const r = await prepareDataUrlForUpload(`data:image/png;base64,${b64(PNG)}`);
  assert.equal(r.ok && r.type, "image/png");
});

await test("svg labelled as jpeg is refused", async () => {
  const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
  const r = await prepareDataUrlForUpload(`data:image/jpeg;base64,${b64(svg)}`);
  assert.equal(r.ok, false);
});

await test("png labelled as jpeg is refused", async () => {
  const r = await prepareDataUrlForUpload(`data:image/jpeg;base64,${b64(PNG)}`);
  assert.equal(r.ok, false);
});

await test("svg, gif and http URLs are refused", async () => {
  for (const u of ["data:image/svg+xml;base64,PHN2Zy8+", "data:image/gif;base64,R0lGODlh", "https://x/y.jpg"]) {
    const r = await prepareDataUrlForUpload(u);
    assert.equal(r.ok, false, u);
    assert.ok(r.ok === false && r.message.length > 10);
  }
});

await test("oversized data URL with no way to shrink it is refused, not uploaded", async () => {
  // No Image/canvas in Node, so the downscale fails; it must not fall through to upload.
  const big = new Uint8Array(MAX_UPLOAD_BYTES + 10);
  big.set(JPEG);
  const r = await prepareDataUrlForUpload(`data:image/jpeg;base64,${b64(big)}`);
  assert.equal(r.ok, false);
});

console.log(`imageUploadPrep: ${passed} checks passed`);
