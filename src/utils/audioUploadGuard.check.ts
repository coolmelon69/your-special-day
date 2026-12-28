/**
 * Self-check for Wrapped custom-song uploads. Written BEFORE the code.
 *
 *   node src/utils/audioUploadGuard.check.ts
 *
 * Only MP3, M4A and AAC may be picked, empty MIME falls back to the
 * extension, and anything over 10 MB is refused before upload.
 */
import assert from "node:assert/strict";

const guard = await import("./audioUploadGuard.ts").catch(() => null);
assert.ok(guard, "src/utils/audioUploadGuard.ts must exist");

const {
  ACCEPT_AUDIO_TYPES,
  ALLOWED_AUDIO_TYPES,
  MAX_AUDIO_BYTES,
  checkAudioFile,
  audioExtensionFor,
  canonicalAudioType,
} = guard;

const MB = 1024 * 1024;
const file = (type: string, size = 2 * MB, name = "song.mp3") => ({ type, size, name });

assert.equal(MAX_AUDIO_BYTES, 10 * MB);
assert.ok(ALLOWED_AUDIO_TYPES.includes("audio/mpeg"));
assert.ok(ALLOWED_AUDIO_TYPES.includes("audio/mp4"));
assert.ok(ALLOWED_AUDIO_TYPES.includes("audio/x-m4a"));
assert.ok(ALLOWED_AUDIO_TYPES.includes("audio/aac"));
for (const t of ALLOWED_AUDIO_TYPES) assert.ok(ACCEPT_AUDIO_TYPES.split(",").includes(t), t);

assert.deepEqual(checkAudioFile(file("audio/mpeg")), { ok: true, type: "audio/mpeg" });
assert.deepEqual(checkAudioFile(file("audio/mp4", 1000, "song.m4a")), { ok: true, type: "audio/mp4" });
assert.deepEqual(checkAudioFile(file("audio/x-m4a", 1000, "song.m4a")), { ok: true, type: "audio/mp4" });
assert.deepEqual(checkAudioFile(file("audio/aac", 1000, "song.aac")), { ok: true, type: "audio/aac" });
assert.equal(checkAudioFile(file("AUDIO/MPEG")).ok, true);

assert.deepEqual(checkAudioFile(file("", 1000, "Our Song.MP3")), { ok: true, type: "audio/mpeg" });
assert.deepEqual(checkAudioFile(file("", 1000, "track.m4a")), { ok: true, type: "audio/mp4" });
assert.deepEqual(checkAudioFile(file("", 1000, "clip.aac")), { ok: true, type: "audio/aac" });

for (const [t, n] of [
  ["audio/wav", "a.wav"],
  ["audio/ogg", "a.ogg"],
  ["video/mp4", "a.mp4"],
  ["image/jpeg", "a.jpg"],
  ["", "a.exe"],
  ["", "noextension"],
]) {
  const r = checkAudioFile(file(t, 1000, n));
  assert.equal(r.ok, false, `${t} ${n}`);
  assert.equal(r.ok === false && r.reason, "type", `${t} ${n}`);
}

assert.equal(checkAudioFile(file("audio/wav", 1000, "cute.mp3")).ok, false);

const empty = checkAudioFile(file("audio/mpeg", 0));
assert.equal(empty.ok === false && empty.reason, "empty");

const over = checkAudioFile(file("audio/mpeg", MAX_AUDIO_BYTES + 1));
assert.equal(over.ok === false && over.reason, "size");
assert.equal(checkAudioFile(file("audio/mpeg", MAX_AUDIO_BYTES)).ok, true);
assert.ok(over.ok === false && over.message.toLowerCase().includes("10"));

assert.equal(canonicalAudioType("audio/mp3"), "audio/mpeg");
assert.equal(canonicalAudioType("audio/x-m4a"), "audio/mp4");
assert.equal(audioExtensionFor("audio/mpeg"), "mp3");
assert.equal(audioExtensionFor("audio/mp4"), "m4a");
assert.equal(audioExtensionFor("audio/aac"), "aac");

console.log("audioUploadGuard.check.ts: all assertions passed");
