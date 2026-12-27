/** The canvas half of turning a photo into a card: open the file, flatten it,
 *  and make JPEGs. The maths, and its checks, are in utils/postcardPhoto.ts. */
import { checkImageFile } from "@/utils/uploadGuard";
import { containRect, flattenPixels } from "@/utils/postcardPhoto";
import type { Corners } from "@/types/postcard";

/** Longest edge we work on. Reading every pixel of a 48MP photo would stall a phone. */
const MAX_WORK_EDGE = 2200;

export interface OpenedPhoto {
  canvas: HTMLCanvasElement;
  /** For showing it on screen. */
  url: string;
}

export interface FlatSide {
  width: number;
  height: number;
  url: string;
  blob: Blob;
  data: Uint8ClampedArray;
}

const makeCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  return { canvas, ctx };
};

const toJpeg = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not make a picture"))), "image/jpeg", 0.88)
  );

/** Open a picked file. Throws an Error whose message can be shown as it is. */
export const openPhoto = async (file: File): Promise<OpenedPhoto> => {
  const check = checkImageFile(file) as { ok: boolean; message?: string };
  if (!check.ok) throw new Error(check.message);

  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("That photo wouldn't open. Try a JPEG or PNG."));
      img.src = src;
    });
    const k = Math.min(1, MAX_WORK_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const { canvas, ctx } = makeCanvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, url: URL.createObjectURL(await toJpeg(canvas)) };
  } finally {
    URL.revokeObjectURL(src);
  }
};

const paint = (width: number, height: number, data: Uint8ClampedArray) => {
  const { canvas, ctx } = makeCanvas(width, height);
  const image = ctx.createImageData(width, height);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  return canvas;
};

export const flattenPhoto = async (photo: OpenedPhoto, corners: Corners): Promise<FlatSide> => {
  const { width: w, height: h } = photo.canvas;
  const pixels = photo.canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const flat = flattenPixels(pixels, w, h, corners);
  const blob = await toJpeg(paint(flat.width, flat.height, flat.data));
  return { ...flat, blob, url: URL.createObjectURL(blob) };
};

/** The picture side, on a card shaped by the writing side. */
export const fitToCard = async (side: FlatSide, cardW: number, cardH: number): Promise<Blob> => {
  const { canvas, ctx } = makeCanvas(cardW, cardH);
  const at = containRect(side.width, side.height, cardW, cardH);
  ctx.fillStyle = "#f1ecf6";
  ctx.fillRect(0, 0, cardW, cardH);
  ctx.drawImage(paint(side.width, side.height, side.data), at.x, at.y, at.width, at.height);
  return toJpeg(canvas);
};
