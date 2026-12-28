/**
 * Rules for a Wrapped custom song. Pure, so
 * `node src/utils/audioUploadGuard.check.ts` can run it.
 *
 * The couple-wrapped-audio bucket uses the same type list and size cap.
 */

const MB = 1024 * 1024;

export const MAX_AUDIO_BYTES = 10 * MB;

/** Browser MIME labels we accept, including empty-type fallbacks. */
export const ALLOWED_AUDIO_TYPES: readonly string[] = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/x-aac",
];

export const ACCEPT_AUDIO_TYPES = [...ALLOWED_AUDIO_TYPES, ".mp3", ".m4a", ".aac"].join(",");

const EXTENSION_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
};

export type AudioGuardResult =
  | { ok: true; type: string }
  | { ok: false; reason: "type" | "size" | "empty"; message: string };

const TYPE_MESSAGE = "That file isn't a song we can use. Pick an MP3, M4A or AAC file.";

const mb = (bytes: number) => Math.round(bytes / MB);

export const canonicalAudioType = (type: string): string => {
  const value = type.toLowerCase().trim();
  if (value === "audio/mp3") return "audio/mpeg";
  if (value === "audio/x-m4a" || value === "audio/m4a") return "audio/mp4";
  if (value === "audio/x-aac") return "audio/aac";
  return value;
};

export const audioExtensionFor = (type: string): string => {
  const canonical = canonicalAudioType(type);
  if (canonical === "audio/mp4") return "m4a";
  if (canonical === "audio/aac") return "aac";
  return "mp3";
};

export const checkAudioFile = (file: { type: string; size: number; name?: string }): AudioGuardResult => {
  let type = (file.type || "").toLowerCase().trim();
  if (!type) {
    const ext = (file.name ?? "").toLowerCase().split(".").pop() ?? "";
    type = (file.name ?? "").includes(".") ? EXTENSION_TYPES[ext] ?? "" : "";
  }

  if (!ALLOWED_AUDIO_TYPES.includes(type)) {
    return { ok: false, reason: "type", message: TYPE_MESSAGE };
  }
  if (!file.size || file.size <= 0) {
    return { ok: false, reason: "empty", message: "That song looks empty. Try picking it again." };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      reason: "size",
      message: `That song is too big (over ${mb(MAX_AUDIO_BYTES)}MB). Pick a smaller one.`,
    };
  }
  return { ok: true, type: canonicalAudioType(type) };
};
