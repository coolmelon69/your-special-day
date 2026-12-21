/**
 * Rules for what a photo upload may be. Pure: no DOM, no Supabase, so
 * `node src/utils/uploadGuard.check.ts` can run it.
 *
 * Two gates, on purpose:
 * - checkImageFile: the file someone picked. Refuses anything that is not a
 *   photo format, and anything absurdly large, before it is even decoded.
 * - checkUploadDataUrl / checkUploadBytes: what actually goes to storage,
 *   after the browser has scaled and re-encoded it. Must be JPEG, PNG or WebP
 *   by its own bytes, and at most MAX_UPLOAD_BYTES.
 *
 * The storage bucket enforces the same type list and size cap on the server
 * (see sql/2026-12-19-secure-photo-uploads.sql), so a client that skips these
 * checks still cannot put an SVG or a 50MB file in the bucket.
 */

const MB = 1024 * 1024;

/** Most a stored photo may weigh. Matches the bucket's file_size_limit. */
export const MAX_UPLOAD_BYTES = 5 * MB;

/** Most a picked file may weigh before we even try to decode it.
 *  A 48MP phone photo is ~15MB; 25MB leaves room without letting a
 *  huge file lock up the page while it decodes. */
export const MAX_INPUT_BYTES = 25 * MB;

/** Longest edge, in px, of a photo after downscaling. */
export const MAX_EDGE = 1920;

/** Formats that can go to storage. Matches the bucket's allowed_mime_types. */
export const ALLOWED_UPLOAD_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

/** Formats a person may pick. HEIC/HEIF come from iPhones; the browser decodes
 *  and re-encodes them to JPEG, so they never reach storage as HEIC. */
export const ALLOWED_INPUT_TYPES: readonly string[] = [...ALLOWED_UPLOAD_TYPES, "image/heic", "image/heif"];

/** For `<input type="file" accept=…>`. A hint to the picker, not a check. */
export const ACCEPT_IMAGE_TYPES = ALLOWED_INPUT_TYPES.join(",");

const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

export type GuardResult =
  | { ok: true; type: string }
  | { ok: false; reason: "type" | "size" | "empty"; message: string };

const TYPE_MESSAGE = "That file isn't a photo we can use. Pick a JPEG, PNG, WebP or iPhone (HEIC) photo.";

const mb = (bytes: number) => Math.round(bytes / MB);

/** Check a picked File (or anything with type, size and name). */
export const checkImageFile = (file: { type: string; size: number; name?: string }): GuardResult => {
  let type = (file.type || "").toLowerCase().trim();
  if (!type) {
    const ext = (file.name ?? "").toLowerCase().split(".").pop() ?? "";
    type = (file.name ?? "").includes(".") ? EXTENSION_TYPES[ext] ?? "" : "";
  }

  if (!ALLOWED_INPUT_TYPES.includes(type)) {
    return { ok: false, reason: "type", message: TYPE_MESSAGE };
  }
  if (!file.size || file.size <= 0) {
    return { ok: false, reason: "empty", message: "That photo looks empty. Try picking it again." };
  }
  if (file.size > MAX_INPUT_BYTES) {
    return {
      ok: false,
      reason: "size",
      message: `That photo is too big (over ${mb(MAX_INPUT_BYTES)}MB). Pick a smaller one.`,
    };
  }
  return { ok: true, type };
};

/** Mime type and decoded byte count of a base64 data URL, without decoding it. */
export const dataUrlInfo = (dataURL: string): { mime: string; bytes: number } | null => {
  const match = /^data:([a-z0-9.+/-]+);base64,(.*)$/is.exec(dataURL ?? "");
  if (!match) return null;
  const body = match[2].replace(/\s/g, "");
  if (body.length === 0 || /[^A-Za-z0-9+/=]/.test(body)) return null;
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  return { mime: match[1].toLowerCase(), bytes: Math.floor((body.length * 3) / 4) - padding };
};

/** Check a data URL that is about to be uploaded. */
export const checkUploadDataUrl = (dataURL: string): GuardResult => {
  const info = dataUrlInfo(dataURL);
  if (!info || !ALLOWED_UPLOAD_TYPES.includes(info.mime)) {
    return { ok: false, reason: "type", message: TYPE_MESSAGE };
  }
  if (info.bytes <= 0) {
    return { ok: false, reason: "empty", message: "That photo looks empty. Try again." };
  }
  if (info.bytes > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: "size",
      message: `That photo is still over ${mb(MAX_UPLOAD_BYTES)}MB after shrinking. Try a smaller one.`,
    };
  }
  return { ok: true, type: info.mime };
};

/** True when a data URL is too heavy to upload as it is and should be scaled down first. */
export const needsDownscale = (dataURL: string): boolean => {
  const info = dataUrlInfo(dataURL);
  return !!info && info.bytes > MAX_UPLOAD_BYTES;
};

/** What the bytes themselves say the image is. Null if not JPEG, PNG or WebP. */
export const sniffImageType = (bytes: Uint8Array): string | null => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
};

/** Final check on the exact bytes going to storage: the label has to match the content. */
export const checkUploadBytes = (bytes: Uint8Array, declaredType: string): GuardResult => {
  const actual = sniffImageType(bytes);
  if (!actual || actual !== declaredType.toLowerCase()) {
    return { ok: false, reason: "type", message: TYPE_MESSAGE };
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: "size",
      message: `That photo is over ${mb(MAX_UPLOAD_BYTES)}MB. Try a smaller one.`,
    };
  }
  return { ok: true, type: actual };
};

/** Size that fits inside maxEdge on the long side, keeping the ratio. Never scales up. */
export const fitWithin = (width: number, height: number, maxEdge: number): { width: number; height: number } => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/** File extension for a stored content type, so the path matches what is inside. */
export const extensionFor = (type: string): string =>
  type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
