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
  customSoundtrackPath,
  soundtrackChoiceFromCopy,
  copyWithSoundtrackChoice,
  formatTrackDuration,
  FALLBACK_SOUNDTRACK_SRC,
  clearCustomSoundtrack,
  isFlatCoupleAudioPath,
  claimAudioFallback,
} = soundtrack;

// --- Catalog ---------------------------------------------------------------
assert.equal(DEFAULT_SOUNDTRACK_ID, "beside_you");
assert.deepEqual(
  WRAPPED_SOUNDTRACKS.map((track) => track.id),
  ["beside_you", "glue", "none", "custom"],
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
assert.equal(WRAPPED_SOUNDTRACKS[3].title, "Your own song");
assert.equal(WRAPPED_SOUNDTRACKS[3].src, undefined);
assert.equal(FALLBACK_SOUNDTRACK_SRC, "/music/beside_you.mp3");

// --- Resolution, default fallback, silent mode, unknown/corrupt ids --------
assert.equal(resolveSoundtrackId("beside_you"), "beside_you");
assert.equal(resolveSoundtrackId("glue"), "glue");
assert.equal(resolveSoundtrackId("none"), "none");
assert.equal(resolveSoundtrackId("custom"), "custom");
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
assert.equal(soundtrackFromCopy({ soundtrack: "custom" }), "custom");

assert.equal(customSoundtrackPath({ soundtrack: "custom", soundtrackPath: "owner-1/song.mp3" }), "owner-1/song.mp3");
assert.equal(customSoundtrackPath({ soundtrack: "custom" }), null);
assert.equal(customSoundtrackPath({ soundtrack: "glue", soundtrackPath: "owner-1/song.mp3" }), null);
assert.deepEqual(
  soundtrackChoiceFromCopy({
    soundtrack: "glue",
    soundtrackPath: "owner-1/ours.mp3",
    soundtrackName: "Ours.mp3",
    soundtrackDuration: "3:12",
  }),
  { id: "glue", path: "owner-1/ours.mp3", name: "Ours.mp3", duration: "3:12" },
);
assert.equal(customSoundtrackPath({ soundtrack: "custom", soundtrackPath: "https://example.com/song.mp3" }), null);
assert.equal(customSoundtrackPath({ soundtrack: "custom", soundtrackPath: "../secret.mp3" }), null);

assert.deepEqual(soundtrackChoiceFromCopy({ soundtrack: "custom", soundtrackPath: "a/b.m4a", soundtrackName: "Ours.m4a", soundtrackDuration: "3:01" }), {
  id: "custom",
  path: "a/b.m4a",
  name: "Ours.m4a",
  duration: "3:01",
});
assert.equal(soundtrackChoiceFromCopy({ soundtrack: "custom" }).id, "beside_you");
assert.equal(soundtrackAudioSrc("custom"), undefined);

assert.equal(formatTrackDuration(167), "2:47");
assert.equal(formatTrackDuration(61.4), "1:01");
assert.equal(formatTrackDuration(-1), "");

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

const customCopy = {
  intro: { hint: "Tap" },
  soundtrack: "custom" as const,
  soundtrackPath: "owner-1/ours.mp3",
  soundtrackName: "Ours.mp3",
  soundtrackDuration: "3:12",
  updatedAt: 1,
};
const keptCustom = copyWithSoundtrackChoice(customCopy, { id: "custom", path: "owner-1/ours.mp3", name: "Ours.mp3", duration: "3:12" });
assert.equal(keptCustom.soundtrack, "custom");
assert.equal(keptCustom.soundtrackPath, "owner-1/ours.mp3");

const afterCustomReset = resetCopyKeepingSoundtrack(defaults, customCopy);
assert.equal(afterCustomReset.intro.hint, "Original");
assert.equal(afterCustomReset.soundtrack, "custom");
assert.equal(afterCustomReset.soundtrackPath, "owner-1/ours.mp3");
assert.equal(afterCustomReset.soundtrackName, "Ours.mp3");

const droppedBrokenCustom = copyWithSoundtrackChoice(customCopy, { id: "custom" });
assert.equal(droppedBrokenCustom.soundtrack, "beside_you");
assert.equal(droppedBrokenCustom.soundtrackPath, "owner-1/ours.mp3");

const presetKeepsCustom = copyWithSoundtrackChoice(customCopy, { id: "glue" });
assert.equal(presetKeepsCustom.soundtrack, "glue");
assert.equal(presetKeepsCustom.soundtrackPath, "owner-1/ours.mp3");
assert.equal(presetKeepsCustom.soundtrackName, "Ours.mp3");

const removed = clearCustomSoundtrack(customCopy);
assert.equal(removed.soundtrack, "beside_you");
assert.equal(removed.soundtrackPath, undefined);
assert.equal(removed.soundtrackName, undefined);
assert.equal(removed.soundtrackDuration, undefined);

assert.equal(isFlatCoupleAudioPath("owner-1/ours.mp3"), true);
assert.equal(isFlatCoupleAudioPath("owner-1/nested/ours.mp3"), false);
assert.equal(isFlatCoupleAudioPath("owner-1"), false);
assert.equal(isFlatCoupleAudioPath("../ours.mp3"), false);

const fallback = { used: false };
assert.equal(claimAudioFallback(fallback), true);
assert.equal(claimAudioFallback(fallback), false);
assert.equal(claimAudioFallback(fallback), false);

console.log("wrappedSoundtrack.check.ts: all assertions passed");
