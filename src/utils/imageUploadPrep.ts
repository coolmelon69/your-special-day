/**
 * Browser side of the upload guard: decode, scale down, re-encode, check.
 *
 * Every upload path goes through here:
 * - a picked file → prepareImageFile → a JPEG data URL no larger than MAX_EDGE
 * - any data URL about to be stored → prepareDataUrlForUpload → a checked Blob
 *
 * Re-encoding through a canvas is the real type check: whatever was picked,
 * what comes out is a plain JPEG made of pixels, with no script, metadata or
 * second file hiding inside it. It also strips the photo's location (EXIF GPS),
 * which a public bucket would otherwise hand to anyone holding the link.
 */

import {
  MAX_EDGE,
  checkImageFile,
  checkUploadBytes,
  checkUploadDataUrl,
  fitWithin,
  needsDownscale,
} from "./uploadGuard.ts";

export type PrepResult = { ok: true; dataURL: string } | { ok: false; message: string };
export type BlobResult = { ok: true; blob: Blob; type: string } | { ok: false; message: string };

const DECODE_MESSAGE =
  "We couldn't open that photo. If it's an iPhone photo, try saving it as a JPEG first.";

const readFileAsDataURL = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode failed"));
    img.src = src;
  });

/** Draw onto a white canvas at most `maxEdge` on the long side and export a JPEG.
 *  White first, because a transparent PNG exported as JPEG turns black. */
const encodeJpeg = (img: HTMLImageElement, maxEdge: number, quality: number): string | null => {
  const { width, height } = fitWithin(img.naturalWidth || img.width, img.naturalHeight || img.height, maxEdge);
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
};

/** Shrink until it fits the upload cap: first at the asked size, then smaller and softer. */
const encodeWithinCap = (img: HTMLImageElement, maxEdge: number, quality: number): string | null => {
  const attempts: Array<[number, number]> = [
    [maxEdge, quality],
    [Math.min(maxEdge, 1600), 0.75],
    [Math.min(maxEdge, 1280), 0.65],
  ];
  let last: string | null = null;
  for (const [edge, q] of attempts) {
    last = encodeJpeg(img, edge, q);
    if (!last) return null;
    if (checkUploadDataUrl(last).ok) return last;
  }
  return last;
};

/**
 * Turn a picked file into an upload-ready JPEG data URL.
 * Refuses non-photos and oversized files before decoding them.
 */
export const prepareImageFile = async (
  file: File,
  opts: { maxEdge?: number; quality?: number } = {}
): Promise<PrepResult> => {
  const check = checkImageFile(file);
  if (check.ok === false) return { ok: false, message: check.message };

  try {
    const img = await loadImage(await readFileAsDataURL(file));
    const dataURL = encodeWithinCap(img, opts.maxEdge ?? MAX_EDGE, opts.quality ?? 0.85);
    if (!dataURL) return { ok: false, message: DECODE_MESSAGE };
    const final = checkUploadDataUrl(dataURL);
    if (final.ok === false) return { ok: false, message: final.message };
    return { ok: true, dataURL };
  } catch {
    return { ok: false, message: DECODE_MESSAGE };
  }
};

const dataUrlToBytes = (dataURL: string): Uint8Array => {
  const binary = atob(dataURL.slice(dataURL.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

/**
 * Last stop before storage. Takes any data URL (camera frame, edited photo,
 * prepared file), scales it down if it is over the cap, and returns a Blob
 * whose bytes have been checked to be a JPEG, PNG or WebP under the cap.
 */
export const prepareDataUrlForUpload = async (dataURL: string): Promise<BlobResult> => {
  let source = dataURL;

  if (needsDownscale(source)) {
    try {
      const shrunk = encodeWithinCap(await loadImage(source), MAX_EDGE, 0.85);
      if (!shrunk) return { ok: false, message: DECODE_MESSAGE };
      source = shrunk;
    } catch {
      return { ok: false, message: DECODE_MESSAGE };
    }
  }

  const label = checkUploadDataUrl(source);
  if (label.ok === false) return { ok: false, message: label.message };

  let bytes: Uint8Array;
  try {
    bytes = dataUrlToBytes(source);
  } catch {
    return { ok: false, message: DECODE_MESSAGE };
  }

  const content = checkUploadBytes(bytes, label.type);
  if (content.ok === false) return { ok: false, message: content.message };

  return { ok: true, blob: new Blob([bytes], { type: content.type }), type: content.type };
};
