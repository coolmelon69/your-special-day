/**
 * The two images printed on a Mystery Gift card: the photo and the mark.
 *
 * Storage reuses the `stamp-photos` bucket rather than adding a second one —
 * same auth, same policies, same public-URL shape. Only the path prefix is
 * new. See sql/2026-08-25-gift-print-images.sql for the two columns that hold
 * the resulting URLs.
 *
 * Which DESIGN a card prints in is not here and is not stored: that is picked
 * on /print/gifts and lives only as long as the sheet does.
 */

import { supabase, isSupabaseAvailable } from "@/utils/supabaseClient";
import { getCurrentUser } from "@/utils/auth";
import { prepareDataUrlForUpload, prepareImageFile } from "@/utils/imageUploadPrep";
import { extensionFor } from "@/utils/uploadGuard";

const BUCKET = "stamp-photos";

/** Which of the two slots on a card an image fills. */
export type PrintSlot = "hero" | "mark";

/** Longest edge, in px, an uploaded print image is kept at.
 *
 *  A card photo prints at roughly 60×85mm, so 1400px is already ~3× what
 *  300dpi needs — but the mark is often a logo whose edges matter, so this
 *  errs high rather than at the print minimum. Above this the upload is
 *  mostly a slower page for no visible ink. */
const MAX_EDGE = 1400;

/** Read a File into a downscaled JPEG data URL.
 *
 *  A phone photo is 4–12MB and every one of those bytes has to travel twice
 *  (up to storage, back down into the sheet preview) before anything prints.
 *  The canvas pass is the cheapest place to stop that. It now goes through the
 *  shared upload guard, so a non-photo (SVG, GIF, PDF) or a huge file is
 *  refused before it is decoded, and the result is capped like every upload.
 *  0.9 rather than the usual 0.85: this one ends up on paper, where JPEG mush
 *  in a flat sky is visible in a way it isn't on screen. */
export const fileToPrintDataURL = async (file: File): Promise<string | null> => {
  const prepared = await prepareImageFile(file, { maxEdge: MAX_EDGE, quality: 0.9 });
  return prepared.ok ? prepared.dataURL : null;
};

/**
 * Put one image in storage and hand back its public URL.
 *
 * The path is fixed per gift and slot, with `upsert`, so re-uploading
 * replaces the file instead of littering the bucket with orphans — and the
 * URL a gift row holds stays valid across replacements.
 */
export const uploadGiftPrintImage = async (
  giftId: string,
  slot: PrintSlot,
  dataURL: string
): Promise<string | null> => {
  if (!isSupabaseAvailable() || !supabase) return null;

  const user = await getCurrentUser();
  if (!user) return null;

  try {
    const prepared = await prepareDataUrlForUpload(dataURL);
    if (prepared.ok === false) {
      console.warn("Gift print image refused before upload:", prepared.message);
      return null;
    }

    const path = `${user.id}/gift-print/${giftId}-${slot}.${extensionFor(prepared.type)}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, prepared.blob, {
        contentType: prepared.type,
        upsert: true,
      });

    if (error) {
      console.error("Error uploading gift print image:", error);
      return null;
    }

    const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl;
    if (!publicUrl) return null;

    /* The path never changes, so a browser that has seen the old file will
       keep showing it. The cache-buster is what makes a replacement visible
       in the sheet preview straight away. */
    return `${publicUrl}?v=${Date.now()}`;
  } catch (e) {
    console.error("Error uploading gift print image:", e);
    return null;
  }
};

/**
 * Record the URLs on the gift row.
 *
 * `null` means "leave this slot alone", `""` means "clear it" — the SQL
 * function relies on that distinction to change one image without touching
 * the other.
 */
export const setGiftPrintImages = async (
  giftId: string,
  hero: string | null,
  mark: string | null
): Promise<boolean> => {
  if (!supabase) return false;

  try {
    const { data, error } = await supabase.rpc("set_mystery_gift_print_images", {
      p_id: giftId,
      p_hero: hero,
      p_mark: mark,
    });
    if (error) {
      console.error("Error saving gift print images:", error);
      return false;
    }
    return data === true;
  } catch (e) {
    console.error("Error saving gift print images:", e);
    return false;
  }
};

/** Upload and record in one step. Returns the stored URL, or null if either half failed. */
export const attachGiftPrintImage = async (
  giftId: string,
  slot: PrintSlot,
  file: File
): Promise<string | null> => {
  const dataURL = await fileToPrintDataURL(file);
  if (!dataURL) return null;

  const url = await uploadGiftPrintImage(giftId, slot, dataURL);
  if (!url) return null;

  const saved = await setGiftPrintImages(
    giftId,
    slot === "hero" ? url : null,
    slot === "mark" ? url : null
  );
  return saved ? url : null;
};

/** Forget an image. The file is left in the bucket; the next upload overwrites it. */
export const clearGiftPrintImage = async (
  giftId: string,
  slot: PrintSlot
): Promise<boolean> =>
  setGiftPrintImages(giftId, slot === "hero" ? "" : null, slot === "mark" ? "" : null);
