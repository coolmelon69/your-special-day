/**
 * Self-check for the Memory Book desktop grid (three stop cards per row from
 * 1024px, phones, tablets and print unchanged). No test framework:
 *   node src/utils/memoryBookGrid.check.ts
 *
 * The photo-panel layout and the viewer's previous/next stepping are pure
 * helpers, tested by behaviour. The grid itself is markup, so those
 * assertions read MemoryBookPage.tsx and pin the classes that make it work.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mosaicLayout, stepPhotoIndex } from "./memoryBookMosaic.ts";

// --- photo panel: shape follows the number of photos at the stop ------------

assert.deepEqual(mosaicLayout(1), { variant: "one", shown: 1, hidden: 0 }, "one photo fills the panel");
assert.deepEqual(mosaicLayout(2), { variant: "two", shown: 2, hidden: 0 }, "two photos split the panel");
assert.deepEqual(mosaicLayout(3), { variant: "three", shown: 3, hidden: 0 }, "three: big photo plus two");
assert.deepEqual(mosaicLayout(4), { variant: "many", shown: 4, hidden: 0 }, "four: big photo plus three, no +N");
assert.deepEqual(mosaicLayout(7), { variant: "many", shown: 4, hidden: 3 }, "seven: four shown, +3 on the last tile");
assert.deepEqual(mosaicLayout(0), { variant: "one", shown: 0, hidden: 0 }, "no photos shows no tiles");

// --- viewer: previous / next stay inside the stop ---------------------------

assert.equal(stepPhotoIndex(0, 1, 3), 1);
assert.equal(stepPhotoIndex(2, 1, 3), 2, "next on the last photo stays put");
assert.equal(stepPhotoIndex(0, -1, 3), 0, "previous on the first photo stays put");
assert.equal(stepPhotoIndex(2, -1, 3), 1);
assert.equal(stepPhotoIndex(0, 1, 1), 0, "a single photo has nowhere to go");

// --- page markup ------------------------------------------------------------

const page = readFileSync(new URL("../pages/MemoryBookPage.tsx", import.meta.url), "utf8");

assert.match(page, /data-testid="memory-pages"[^>]*lg:grid-cols-3|lg:grid-cols-3[^>]*data-testid="memory-pages"/,
  "the stop list is a three-column grid from lg (1024px)");
assert.match(page, /lg:max-w-none/, "the grid uses the full container width on desktop");
assert.match(page, /data-testid="memory-stop-card"[^>]*lg:hidden[^>]*print:block|lg:hidden[^>]*print:block[^>]*data-testid="memory-stop-card"/s,
  "today's stacked card stays for phones, tablets and print");
assert.match(page, /data-testid="memory-grid-card"[^>]*hidden lg:flex[^>]*print:hidden|hidden lg:flex[^>]*print:hidden[^>]*data-testid="memory-grid-card"/s,
  "the grid card shows only on desktop screens, never in print");
assert.match(page, /mosaicLayout\(/, "the grid card's photo panel uses mosaicLayout");
assert.match(page, /ArrowLeft/, "the viewer steps back with the left arrow key");
assert.match(page, /ArrowRight/, "the viewer steps forward with the right arrow key");
assert.match(page, /aria-label="Previous photo"/, "the viewer has a previous button");
assert.match(page, /aria-label="Next photo"/, "the viewer has a next button");

console.log("memoryBookGrid.check: all assertions passed");
