// Photo upload utilities for Supabase Storage

import { supabase, isSupabaseAvailable } from "./supabaseClient";
import { getCurrentUser } from "./auth";
import { prepareDataUrlForUpload } from "./imageUploadPrep";
import { extensionFor } from "./uploadGuard";
import type { FailureInfo } from "./offlineQueue";

const STORAGE_BUCKET = "stamp-photos"; // Supabase Storage bucket name

export type SentPhoto = { ok: true; path: string } | { ok: false; error: FailureInfo };

/** Storage answers most refusals with a 400 and puts the real code in `statusCode`. */
const storageFailure = (error: { message?: string; status?: number | string; statusCode?: number | string }): FailureInfo => {
  const message = error.message ?? "unknown error";
  if (/\bjwt\b|token.*expired/i.test(message)) return { status: 401, message };
  const status = Number(error.statusCode) || Number(error.status) || undefined;
  return status ? { status, message } : { message };
};

/**
 * Send a photo to `ownerId`'s own folder, and say why when it can't be sent.
 * The same photo id always lands on the same path, so sending it twice leaves
 * one picture.
 */
export const sendPhoto = async (
  dataURL: string,
  stampKey: string,
  photoId: string,
  ownerId: string
): Promise<SentPhoto> => {
  if (!isSupabaseAvailable() || !supabase) return { ok: false, error: { message: "Supabase is not available" } };
  try {
    // Type allowlist, size cap and downscale (see uploadGuard.ts). The bucket
    // enforces the same rules server-side.
    const prepared = await prepareDataUrlForUpload(dataURL);
    if (prepared.ok === false) {
      console.warn("Photo refused before upload:", prepared.message);
      return { ok: false, error: { status: 422, message: prepared.message } };
    }
    const { blob, type } = prepared;

    // Create file name: user_id/stamp_key/photo_id.<ext>
    // Sanitize stampKey for use in file path (replace special chars)
    const sanitizedStampKey = stampKey.replace(/[^a-zA-Z0-9-_]/g, "_");
    const fileName = `${ownerId}/${sanitizedStampKey}/${photoId}.${extensionFor(type)}`;

    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(fileName, blob, {
      contentType: type,
      upsert: true, // Overwrite if exists
    });
    if (error) {
      console.error("Error uploading photo to storage:", error);
      return { ok: false, error: storageFailure(error) };
    }

    // Private bucket: store the object path. It is turned into a short-lived
    // signed URL at render time (see signedPhoto.ts), so nothing public leaks.
    return { ok: true, path: fileName };
  } catch (error) {
    console.error("Error sending photo:", error);
    return { ok: false, error: { message: error instanceof Error ? error.message : String(error) } };
  }
};

/**
 * Upload a photo to Supabase Storage
 * @param dataURL - The data URL of the photo (from canvas or file)
 * @param stampKey - The stamp identifier (e.g., "10:00AM-Breakfast")
 * @param photoId - Unique photo ID
 * @returns The object path of the uploaded photo, or null if upload fails
 */
export const uploadPhotoToStorage = async (
  dataURL: string,
  stampKey: string,
  photoId: string
): Promise<string | null> => {
  const user = await getCurrentUser();
  if (!user) {
    console.warn("User must be authenticated to upload photos");
    return null;
  }
  const sent = await sendPhoto(dataURL, stampKey, photoId, user.id);
  return sent.ok ? sent.path : null;
};

/** Take back a picture that was deleted on the phone while it was being sent. */
export const removeSentPhoto = async (path: string): Promise<void> => {
  await supabase?.storage.from(STORAGE_BUCKET).remove([path]);
};

/**
 * Delete a photo from Supabase Storage
 * @param imageUrl - The public URL of the photo to delete
 * @returns True if deletion was successful, false otherwise
 */
export const deletePhotoFromStorage = async (
  imageUrl: string
): Promise<boolean> => {
  if (!isSupabaseAvailable() || !supabase) {
    console.warn("Supabase is not available for photo deletion");
    return false;
  }

  // Get current user
  const user = await getCurrentUser();
  if (!user) {
    console.warn("User must be authenticated to delete photos");
    return false;
  }

  try {
    // Extract file path from URL
    // URL format: https://[project].supabase.co/storage/v1/object/public/stamp-photos/user_id/stamp_key/photo_id.jpg
    const urlParts = imageUrl.split(`/${STORAGE_BUCKET}/`);
    if (urlParts.length !== 2) {
      console.error("Invalid image URL format:", imageUrl);
      return false;
    }

    const filePath = urlParts[1];
    console.log(`Deleting photo from storage: ${filePath}`);

    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([filePath]);

    if (error) {
      console.error("Error deleting photo from storage:", error);
      return false;
    }

    console.log(`Photo deleted successfully: ${filePath}`);
    return true;
  } catch (error) {
    console.error("Error in deletePhotoFromStorage:", error);
    return false;
  }
};
