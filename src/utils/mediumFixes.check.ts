/**
 * Self-check for the medium-tier screen fixes, issues 14 to 22 of the bug review.
 * No test framework:
 *   node src/utils/mediumFixes.check.ts
 * Node strips the TypeScript types natively.
 *
 * The pure helpers are tested by behaviour. The rest are markup fixes with no
 * logic to call from Node, so those assertions read the source and pin the
 * one property that was wrong (a class, a handler, a guard) so it can't drift
 * back without this script saying so.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resetKeysChanged } from "./errorBoundaryReset.ts";
import { isVideoFrameReady, isBlankCapture } from "./cameraCapture.ts";
import { fitWithin } from "./imageFit.ts";
import { createLatestGate } from "./latestGate.ts";
import { nextTrapIndex } from "./focusTrap.ts";
import { redeemErrorMessage } from "./couponMessages.ts";

const read = (path: string) => readFileSync(path, "utf8");

// --- 14. one page crash hides the whole nav; "Try again" doesn't recover -------

assert.equal(resetKeysChanged(["/stamps"], ["/stamps"]), false, "same route keeps the error screen");
assert.equal(resetKeysChanged(["/stamps"], ["/coupons"]), true, "moving to another page clears the error");
assert.equal(resetKeysChanged(undefined, ["/"]), true);
assert.equal(resetKeysChanged(["/a", 1], ["/a"]), true, "a different length counts as a change");
assert.equal(resetKeysChanged([], []), false);

{
  const app = read("src/SiteGate.tsx");
  // The nav must sit outside the boundary that guards the pages, so a crashing
  // page leaves the nav on screen.
  const siteContent = app.slice(app.indexOf("const SiteContent"), app.indexOf("const SiteGate"));
  const nav = siteContent.indexOf("<NavigationBar />");
  const pageBoundary = siteContent.indexOf("<ErrorBoundary resetKeys={[location.pathname]}>");
  const routes = siteContent.indexOf("<AnimatedRoutes />");
  assert.ok(nav > -1 && pageBoundary > -1 && routes > -1, "SiteContent renders the nav and a page boundary that resets on navigation");
  assert.ok(nav < pageBoundary && pageBoundary < routes, "the page boundary wraps the routes and not the nav");

  const boundarySrc = read("src/components/ErrorBoundary.tsx");
  // "Try again" has to remount the children; clearing hasError alone re-renders
  // the same broken tree, which throws again straight away.
  assert.match(boundarySrc, /attempt: s\.attempt \+ 1/, "Try again bumps the remount key");
  assert.match(boundarySrc, /key=\{this\.state\.attempt\}/, "children are keyed by the attempt");
  assert.match(boundarySrc, /resetKeysChanged\(/, "boundary clears itself when its reset keys change");
}

// --- 15. stamp popup can't scroll on small phones; close button is tiny ----------

{
  const stamps = read("src/pages/StampsPage.tsx");
  const modal = stamps.slice(stamps.indexOf("{/* Pixel Modal */}"), stamps.indexOf("{/* Photos section */}"));
  assert.match(modal, /fixed inset-0 z-50[^"]*overflow-y-auto/, "the popup's layer scrolls");
  assert.doesNotMatch(
    modal.split("\n").find((l) => l.includes("fixed inset-0 z-50")) ?? "",
    /\bitems-center\b/,
    "the popup is not pinned to the vertical centre (a tall card's top was cut off above the screen)",
  );
  assert.match(modal, /aria-label="Close"/, "the close button has a name");
  assert.match(modal, /w-11 h-11/, "the close button is 44px");
}

// --- 16. camera roll: delete asks nothing; the viewer's X leaves the page ---------

{
  const camera = read("src/pages/CameraPage.tsx");
  const viewer = camera.slice(camera.indexOf("{selectedPhoto && ("));
  assert.doesNotMatch(viewer, /navigate\(['"]\/['"]\)/, "the viewer's X closes the viewer, not the page");
  assert.match(camera, /pendingDeleteId/, "delete goes through a confirmation step");
  assert.match(camera, /AlertDialog/, "the confirmation is a real dialog");
  assert.doesNotMatch(
    viewer.slice(0, viewer.indexOf("<img")),
    /handleDeletePhoto\(selectedPhoto\.id\)/,
    "the viewer's Delete button no longer deletes straight away",
  );
}

// --- 17. delete buttons are invisible but still tappable on phones -----------------

{
  // Hidden until hover is fine with a mouse. On a touchscreen there is no hover,
  // so the button sat at opacity 0 and still took taps.
  const files = [
    "src/pages/StampsPage.tsx",
    "src/pages/MemoryBookPage.tsx",
    "src/components/TimelineSection.tsx",
  ];
  for (const file of files) {
    const src = read(file);
    for (const line of src.split("\n")) {
      if (!/opacity-0/.test(line) || !/group-hover:opacity-100/.test(line)) continue;
      assert.match(
        line,
        /\[@media\(hover:hover\)\]:opacity-0/,
        `${file}: a hover-revealed button must only hide on devices that can hover:\n${line.trim()}`,
      );
      assert.doesNotMatch(
        line,
        /(^|["\s])opacity-0(\s|")/,
        `${file}: no bare opacity-0 left on a hover-revealed button:\n${line.trim()}`,
      );
    }
  }
}

// --- 18. tapping capture too early saves an empty photo --------------------------

assert.equal(isVideoFrameReady({ readyState: 0, videoWidth: 0, videoHeight: 0 }), false, "nothing loaded");
assert.equal(isVideoFrameReady({ readyState: 1, videoWidth: 1280, videoHeight: 720 }), false, "metadata only, no frame");
assert.equal(isVideoFrameReady({ readyState: 2, videoWidth: 0, videoHeight: 0 }), false, "frame but no size");
assert.equal(isVideoFrameReady({ readyState: 2, videoWidth: 1280, videoHeight: 720 }), true);
assert.equal(isVideoFrameReady({ readyState: 4, videoWidth: 640, videoHeight: 480 }), true);
assert.equal(isVideoFrameReady(null), false);

assert.equal(isBlankCapture("data:,"), true, "what a 0x0 canvas returns");
assert.equal(isBlankCapture(""), true);
assert.equal(isBlankCapture("data:image/jpeg;base64,"), true);
assert.equal(isBlankCapture("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ" + "A".repeat(400)), false);

{
  for (const file of ["src/pages/CameraPage.tsx", "src/components/PhotoCaptureModal.tsx"]) {
    const src = read(file);
    assert.match(src, /isVideoFrameReady\(/, `${file}: capture waits for a real frame`);
    assert.match(src, /isBlankCapture\(/, `${file}: an empty capture is never saved`);
  }
}

// --- 19. profile photo uploads full size; failures are silent -----------------------

assert.deepEqual(fitWithin(4032, 3024, 800), { width: 800, height: 600 });
assert.deepEqual(fitWithin(3024, 4032, 800), { width: 600, height: 800 });
assert.deepEqual(fitWithin(500, 300, 800), { width: 500, height: 300 }, "never upscales");
assert.deepEqual(fitWithin(1000, 999, 800), { width: 800, height: 799 });
assert.deepEqual(fitWithin(0, 0, 800), { width: 0, height: 0 });

{
  const page = read("src/pages/TrainerCardPage.tsx");
  const handler = page.slice(page.indexOf("const handlePhoto"), page.indexOf("return (", page.indexOf("const handlePhoto")));
  assert.match(handler, /downscaleDataUrl\(/, "the portrait is shrunk before upload");
  assert.match(handler, /toast\.error\(/, "a failed upload tells her");
}

// --- 20. editor preview is heavy on phones and can show an older state -------------

{
  const gate = createLatestGate();
  const first = gate.next();
  const second = gate.next();
  assert.equal(gate.isLatest(first), false, "an older render is stale once a newer one starts");
  assert.equal(gate.isLatest(second), true);
  const third = gate.next();
  assert.equal(gate.isLatest(second), false);
  assert.equal(gate.isLatest(third), true);
}

{
  const editor = read("src/components/PhotoEditor.tsx");
  const render = editor.slice(editor.indexOf("const renderPreview"), editor.indexOf("const drawSticker"));
  assert.match(render, /isLatest\(/, "a slow render that finishes late is dropped");
  assert.doesNotMatch(render, /canvasToDataURL\(/, "the preview no longer encodes a JPEG on every change");
  const effect = editor.slice(editor.indexOf("// Render preview when"), editor.indexOf("// Update overlay"));
  assert.doesNotMatch(effect, /stickers/, "moving a sticker doesn't re-run the filter pipeline");
  assert.match(effect, /setTimeout\(/, "slider drags are debounced");
}

// --- 21. coupon popup: focus jumps around; signed-out users get a confusing error ----

assert.equal(nextTrapIndex(3, 2, false), 0, "Tab on the last element wraps to the first");
assert.equal(nextTrapIndex(3, 0, true), 2, "Shift+Tab on the first wraps to the last");
assert.equal(nextTrapIndex(3, 1, false), null, "Tab in the middle moves normally");
assert.equal(nextTrapIndex(3, -1, false), 0, "focus outside the dialog comes back in");
assert.equal(nextTrapIndex(0, -1, false), null, "nothing to focus");

assert.match(redeemErrorMessage("signed-out"), /sign in/i, "signed out says to sign in");
assert.doesNotMatch(redeemErrorMessage("signed-out"), /hiccup/i);
assert.match(redeemErrorMessage("failed"), /try again/i);

{
  const modal = read("src/components/VoucherModal.tsx");
  // The handoff effect must depend on isOpen alone. When isProcessing or the
  // parent's onClose changed, the old effect's cleanup sent focus back to the
  // page and the new run pulled it into the dialog again.
  assert.match(modal, /\}, \[isOpen\]\);/, "focus handoff runs once per open");
  assert.match(modal, /onCloseRef/, "Escape reads the latest onClose without re-running the effect");
  assert.match(modal, /nextTrapIndex\(/, "Tab stays inside the dialog");
  assert.match(modal, /h-11 w-11/, "close button reaches 44px");

  const section = read("src/components/GiftCouponsSection.tsx");
  const redeem = section.slice(section.indexOf("const handleRedeem"), section.indexOf("const handleCloseModal"));
  assert.match(redeem, /redeemErrorMessage\("signed-out"\)/, "signed-out gets its own message");
}

// --- 22. iPhone zooms in on the login and editor fields ----------------------------

{
  // iOS Safari zooms any focused field whose text is under 16px. Raising the
  // floor on touch screens is the fix; maximum-scale=1 would also block pinch zoom.
  const css = read("src/index.css");
  assert.match(
    css,
    /@media \(pointer: coarse\)\s*\{\s*input,\s*select,\s*textarea\s*\{\s*font-size: max\(16px, 1em\) !important;/,
    "fields never drop under 16px on touch screens",
  );
  const html = read("index.html");
  assert.doesNotMatch(html, /maximum-scale|user-scalable=no/, "pinch zoom stays available");
}

console.log("mediumFixes.check.ts: all assertions passed");
