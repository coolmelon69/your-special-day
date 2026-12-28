/**
 * Tests for what the home gallery says. Written before the change.
 *
 *   node src/utils/galleryView.check.ts
 *
 * Someone signed in read "a sample page, until you sign in" whenever their
 * photos weren't there yet, or there were none, or the one read after signing
 * in had failed, which only a reload tried again.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gallery = await import("./galleryView.ts").catch(() => null);
const read = (path: string): string => readFileSync(path, "utf8");

let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};

test("signed out is the only time it is a sample page", () => {
  assert.equal(gallery!.galleryView(false, 0, "ready"), "sample");
  assert.equal(gallery!.galleryView(false, 3, "ready"), "sample");
  for (const state of ["loading", "ready", "failed"] as const) {
    for (const count of [0, 5]) assert.notEqual(gallery!.galleryView(true, count, state), "sample");
  }
});
test("photos on the phone show at once, whatever the cloud is doing", () => {
  for (const state of ["loading", "ready", "failed"] as const) assert.equal(gallery!.galleryView(true, 5, state), "own");
});
test("no photos yet, none at all, and couldn't load are three different things", () => {
  assert.equal(gallery!.galleryView(true, 0, "loading"), "loading");
  assert.equal(gallery!.galleryView(true, 0, "ready"), "empty");
  assert.equal(gallery!.galleryView(true, 0, "failed"), "failed");
});
test("someone signed in with no photos is not shown the sample's numbers", () => {
  assert.match(read("src/components/GallerySection.tsx"), /view === "sample"\s*\?\s*sampleLeaves/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
