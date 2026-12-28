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
  sniffAudioKind,
  checkAudioBytes,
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

const ID3 = Uint8Array.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00]);
const MP3_FRAME = Uint8Array.from([0xff, 0xfb, 0x90, 0x00]); // 0xFFE sync, layer 01
const AAC_ADTS = Uint8Array.from([0xff, 0xf1, 0x50, 0x80]); // 0xFFF sync, layer 00
const M4A = Uint8Array.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
const WAV = new TextEncoder().encode("RIFF....WAVEfmt ");
const TEXT = new TextEncoder().encode("this is not a song");

assert.equal(sniffAudioKind(ID3), "mp3");
assert.equal(sniffAudioKind(MP3_FRAME), "mp3");
assert.equal(sniffAudioKind(AAC_ADTS), "aac");
assert.equal(sniffAudioKind(M4A), "m4a");
assert.equal(sniffAudioKind(WAV), null);
assert.equal(sniffAudioKind(TEXT), null);

assert.equal(checkAudioBytes(ID3, "audio/mpeg").ok, true);
assert.equal(checkAudioBytes(M4A, "audio/mp4").ok, true);
assert.equal(checkAudioBytes(AAC_ADTS, "audio/aac").ok, true);
assert.equal(checkAudioBytes(WAV, "audio/mpeg").ok, false);
assert.equal(checkAudioBytes(TEXT, "audio/mpeg").ok, false);
assert.equal(checkAudioBytes(M4A, "audio/mpeg").ok, false);

console.log("audioUploadGuard.check.ts: all assertions passed");
