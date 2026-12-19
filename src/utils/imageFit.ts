/**
 * Scale a width and height down so the longer side is at most `max`, keeping
 * the aspect ratio. Never scales up: a small image stays as it is.
 */
export const fitWithin = (
  width: number,
  height: number,
  max: number,
): { width: number; height: number } => {
  const longest = Math.max(width, height);
  if (longest <= max || longest <= 0) return { width, height };
  const scale = max / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

/**
 * Shrink an image data URL so its longer side is at most `max` pixels, as a
 * JPEG. Used for the trainer portrait, which used to upload a phone photo at
 * full size (several MB) to show it in a small circle. Browser only.
 */
export const downscaleDataUrl = (dataUrl: string, max = 800, quality = 0.85): Promise<string> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, max);
      if (!width || !height) {
        reject(new Error("Image has no size"));
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Failed to get canvas context"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = dataUrl;
  });
