/**
 * Critical #13: the photo editor closes before the save finishes, so a failed
 * save goes unnoticed. Written BEFORE the fix.
 *
 *   node src/utils/photoSaveFlow.check.ts
 *
 * PhotoEditor called onSave() without awaiting it, then onClose() straight
 * away. The parents' save handlers caught their own errors and only logged
 * them. So the editor vanished, the photo was gone, and nothing said so.
 *
 * Now the editor runs the save through savePhotoThenClose(): it waits for the
 * save, closes only when it worked, and on failure stays open with the edited
 * photo and tells her it didn't save. The handlers rethrow so it can tell.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { savePhotoThenClose } from "./photoSaveFlow.ts";

let passed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

await test("closes only after the save has finished", async () => {
  const events: string[] = [];
  let finish!: () => void;
  const run = savePhotoThenClose({
    save: () => new Promise<void>((res) => { finish = () => { events.push("saved"); res(); }; }),
    close: () => events.push("closed"),
    onError: () => events.push("error"),
  });
  await Promise.resolve();
  assert.deepEqual(events, [], "must not close while the save is still running");
  finish();
  assert.equal(await run, true);
  assert.deepEqual(events, ["saved", "closed"]);
});

await test("a failed save keeps the editor open and reports it", async () => {
  const events: string[] = [];
  const result = await savePhotoThenClose({
    save: () => Promise.reject(new Error("QuotaExceededError")),
    close: () => events.push("closed"),
    onError: (e) => events.push(`error:${(e as Error).message}`),
  });
  assert.equal(result, false);
  assert.deepEqual(events, ["error:QuotaExceededError"]);
});

await test("a save that throws synchronously is reported too", async () => {
  const events: string[] = [];
  const result = await savePhotoThenClose({
    save: () => { throw new Error("boom"); },
    close: () => events.push("closed"),
    onError: () => events.push("error"),
  });
  assert.equal(result, false);
  assert.deepEqual(events, ["error"]);
});

// --- the wiring ------------------------------------------------------------------

const editor = readFileSync("src/components/PhotoEditor.tsx", "utf8");
const stampsPage = readFileSync("src/pages/StampsPage.tsx", "utf8");
const timeline = readFileSync("src/components/TimelineSection.tsx", "utf8");

await test("the editor's onSave is async and awaited", () => {
  assert.match(editor, /onSave: \(photo: Omit<Photo, "id" \| "timestamp">\) => Promise<void>/);
  assert.match(editor, /savePhotoThenClose\(/);
  assert.doesNotMatch(editor, /\}\);\s*\n\s*onClose\(\);/, "no bare onClose() right after onSave()");
});

await test("the editor can't be closed mid-save", () => {
  assert.match(editor, /disabled=\{isProcessing\}[\s\S]{0,200}onClick=\{onClose\}|onClick=\{onClose\}[\s\S]{0,200}disabled=\{isProcessing\}/);
});

for (const [name, src] of [["StampsPage", stampsPage], ["TimelineSection", timeline]] as const) {
  await test(`${name}'s save handler lets a failure reach the editor`, () => {
    const handler = src.slice(src.indexOf("const handlePhotoSave"), src.indexOf("const handleDeletePhoto"));
    assert.match(handler, /throw error;/);
  });
}

console.log(`\n${passed} passed`);
