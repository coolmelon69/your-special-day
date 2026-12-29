/**
 * Remove + Save must drop custom song keys from the persisted copy.
 * Slide-word saves must still keep fields they do not touch.
 *
 *   node src/utils/wrappedCopyPersist.check.ts
 */
import assert from "node:assert/strict";
import { WRAPPED_TEMPLATE_DEFAULTS } from "../components/wrapped/copy.ts";
import { clearCustomSoundtrack } from "./wrappedSoundtrack.ts";

const persist = await import("./wrappedCopyPersist.ts").catch(() => null);
assert.ok(persist, "src/utils/wrappedCopyPersist.ts must exist");

const { nextWrappedCopyToPersist } = persist;

const cached = {
  ...WRAPPED_TEMPLATE_DEFAULTS,
  soundtrack: "custom" as const,
  soundtrackPath: "owner-1/ours.mp3",
  soundtrackName: "Ours.mp3",
  soundtrackDuration: "0:08",
  updatedAt: 1,
};

const afterRemove = clearCustomSoundtrack(cached);
const persisted = nextWrappedCopyToPersist(cached, afterRemove);
assert.equal(persisted.soundtrack, "beside_you");
assert.equal("soundtrackPath" in persisted, false);
assert.equal("soundtrackName" in persisted, false);
assert.equal("soundtrackDuration" in persisted, false);

const wordEdit = {
  ...cached,
  intro: { ...cached.intro, hint: "Edited hint" },
};
const kept = nextWrappedCopyToPersist(cached, wordEdit);
assert.equal(kept.intro.hint, "Edited hint");
assert.equal(kept.soundtrack, "custom");
assert.equal(kept.soundtrackPath, "owner-1/ours.mp3");
assert.equal(kept.soundtrackName, "Ours.mp3");
assert.equal(kept.soundtrackDuration, "0:08");

const partial = nextWrappedCopyToPersist(cached, { updatedAt: 2 });
assert.equal(partial.soundtrackPath, "owner-1/ours.mp3");
assert.equal(partial.updatedAt, 2);

console.log("wrappedCopyPersist.check.ts: all assertions passed");
