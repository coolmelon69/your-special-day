/**
 * Self-check for the couple's /wrapped soundtrack. Written BEFORE the code.
 *
 *   node src/utils/wrappedSoundtrack.check.ts
 *
 * Goal: missing or broken saved ids fall back to Beside you, "No music"
 * resolves to silence, and editing or resetting slide words never drops
 * the chosen track.
 */
import assert from "node:assert/strict";

const soundtrack = await import("./wrappedSoundtrack.ts").catch(() => null);
assert.ok(soundtrack, "src/utils/wrappedSoundtrack.ts must exist");

const {
  WRAPPED_SOUNDTRACKS,
  DEFAULT_SOUNDTRACK_ID,
  resolveSoundtrackId,
  soundtrackAudioSrc,
  soundtrackFromCopy,
  copyWithSoundtrack,
  resetCopyKeepingSoundtrack,
} = soundtrack;

// --- Catalog ---------------------------------------------------------------
assert.equal(DEFAULT_SOUNDTRACK_ID, "beside_you");
assert.deepEqual(
  WRAPPED_SOUNDTRACKS.map((track) => track.id),
  ["beside_you", "glue", "none"],
);
assert.equal(WRAPPED_SOUNDTRACKS[0].title, "Beside you");
assert.equal(WRAPPED_SOUNDTRACKS[0].duration, "2:47");
assert.equal(WRAPPED_SOUNDTRACKS[0].src, "/music/beside_you.mp3");
assert.equal(WRAPPED_SOUNDTRACKS[0].isDefault, true);
assert.equal(WRAPPED_SOUNDTRACKS[1].title, "Glue");
assert.equal(WRAPPED_SOUNDTRACKS[1].duration, "2:15");
assert.equal(WRAPPED_SOUNDTRACKS[1].src, "/music/glue.mp3");
assert.equal(WRAPPED_SOUNDTRACKS[2].title, "No music");
assert.equal(WRAPPED_SOUNDTRACKS[2].src, undefined);

// --- Resolution, default fallback, silent mode, unknown/corrupt ids --------
assert.equal(resolveSoundtrackId("beside_you"), "beside_you");
assert.equal(resolveSoundtrackId("glue"), "glue");
assert.equal(resolveSoundtrackId("none"), "none");
assert.equal(resolveSoundtrackId(undefined), "beside_you");
assert.equal(resolveSoundtrackId(null), "beside_you");
assert.equal(resolveSoundtrackId(""), "beside_you");
assert.equal(resolveSoundtrackId("BESIDE_YOU"), "beside_you");
assert.equal(resolveSoundtrackId("spotify:track:abc"), "beside_you");
assert.equal(resolveSoundtrackId(12), "beside_you");
assert.equal(resolveSoundtrackId({ id: "glue" }), "beside_you");

assert.equal(soundtrackAudioSrc("beside_you"), "/music/beside_you.mp3");
assert.equal(soundtrackAudioSrc("glue"), "/music/glue.mp3");
assert.equal(soundtrackAudioSrc("none"), undefined);
assert.equal(soundtrackAudioSrc("nope"), "/music/beside_you.mp3");

assert.equal(soundtrackFromCopy(null), "beside_you");
assert.equal(soundtrackFromCopy(undefined), "beside_you");
assert.equal(soundtrackFromCopy({}), "beside_you");
assert.equal(soundtrackFromCopy({ soundtrack: "glue" }), "glue");
assert.equal(soundtrackFromCopy({ soundtrack: "none" }), "none");
assert.equal(soundtrackFromCopy({ soundtrack: "corrupt" }), "beside_you");

// --- Preserve soundtrack across copy updates and resets --------------------
const words = { intro: { hint: "Tap" }, soundtrack: "glue" as const, updatedAt: 1 };
const defaults = { intro: { hint: "Original" }, soundtrack: "beside_you" as const, updatedAt: 0 };

assert.deepEqual(copyWithSoundtrack(words, "none"), { ...words, soundtrack: "none" });
assert.equal(copyWithSoundtrack(words, "nope").soundtrack, "beside_you");
assert.equal(words.soundtrack, "glue", "copyWithSoundtrack does not mutate");

const afterWordSave = copyWithSoundtrack({ ...words, intro: { hint: "Edited" } }, words.soundtrack);
assert.equal(afterWordSave.intro.hint, "Edited");
assert.equal(afterWordSave.soundtrack, "glue");

const afterReset = resetCopyKeepingSoundtrack(defaults, words);
assert.equal(afterReset.intro.hint, "Original");
assert.equal(afterReset.soundtrack, "glue");
assert.equal(afterReset.updatedAt, 0);

const silentReset = resetCopyKeepingSoundtrack(defaults, { soundtrack: "none" });
assert.equal(silentReset.soundtrack, "none");

const missingReset = resetCopyKeepingSoundtrack(defaults, {});
assert.equal(missingReset.soundtrack, "beside_you");

console.log("wrappedSoundtrack.check.ts: all assertions passed");
