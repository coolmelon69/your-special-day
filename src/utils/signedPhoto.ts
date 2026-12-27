/**
 * Private-bucket photo access.
 *
 * stamp-photos is (becoming) a private bucket, so a photo can no longer be
 * shown by a public URL anyone could open. Instead the app signs a short-lived
 * URL for the owner and their partner at the moment it renders, from the
 * object path. Supabase checks the storage RLS policies when it signs, so only
 * the owner or partner gets a working URL.
 *
 * What is stored (in checkpoint_photos.storage_url, stamps_progress.image_url,
 * diary_entries.photos, profiles.photo_url) stays the object path, or an old
 * public URL for the ~98 photos already saved — storagePathFromValue accepts
 * either, so nothing already stored breaks when the bucket flips.
 *
 * The pure parts (path parsing, freshness) live here with no Supabase import so
 * signedPhoto.check.ts can run them under plain node; the signing wrappers take
 * the client as an argument for the same reason.
 */

export const BUCKET = "stamp-photos";

/** How long a signed URL lasts. Long enough for a browsing session, short
 *  enough that a leaked URL dies quickly. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

/** Re-sign this many seconds before real expiry, so a URL already handed to an
 *  <img> is never used right as it dies. */
const REFRESH_MARGIN_SECONDS = 60;

export type CachedSignedUrl = {
  url: string;
  /** ms epoch when createSignedUrl was called. */
  signedAt: number;
};

const looksLikePath = (p: string): boolean =>
  p.length > 0 &&
  !p.includes("://") &&
  !p.startsWith("/") &&
  !p.split("/").some((seg) => seg === "" || seg === "." || seg === "..");

/**
 * The object path inside stamp-photos for a stored value, or null when the
 * value is not one of ours (a local data/blob URL, a foreign host, a different
 * bucket, or a path that tries to escape with ".."). A null is shown as-is and
 * never signed.
 */
export const storagePathFromValue = (value: unknown): string | null => {
  if (typeof value !== "string" || value === "") return null;
  if (value.startsWith("data:") || value.startsWith("blob:")) return null;

  let candidate = value;
  const marker = `/${BUCKET}/`;
  if (value.includes("://")) {
    const i = value.indexOf(marker);
    if (i === -1) return null; // some other URL, not our bucket
    candidate = value.slice(i + marker.length);
  }

  // Drop any query (?token=..., ?v=...) or fragment.
  candidate = candidate.split("?")[0].split("#")[0];

  return looksLikePath(candidate) ? candidate : null;
};

/** Whether a cached signed URL can still be reused at `now` (ms epoch). */
export const signedUrlIsFresh = (entry: CachedSignedUrl | undefined, now: number): boolean => {
  if (!entry) return false;
  const ageSeconds = (now - entry.signedAt) / 1000;
  return ageSeconds < SIGNED_URL_TTL_SECONDS - REFRESH_MARGIN_SECONDS;
};

// --- Signing (thin wrappers over the Supabase client) --------------------------
//
// Kept out of the pure section above and given the client as an argument so the
// check file never imports Supabase.

type StorageClientLike = {
  storage: {
    from: (bucket: string) => {
      createSignedUrl: (
        path: string,
        expiresIn: number,
      ) => Promise<{ data: { signedUrl: string } | null; error: unknown }>;
      createSignedUrls: (
        paths: string[],
        expiresIn: number,
      ) => Promise<{ data: Array<{ path: string | null; signedUrl: string | null }> | null; error: unknown }>;
    };
  };
};

const cache = new Map<string, CachedSignedUrl>();

/**
 * Turn a stored value into a viewable URL. Returns a signed URL for one of our
 * objects (cached until near expiry), the value unchanged when it is a local
 * data/blob URL or not ours, or null when there is nothing to show.
 */
export const getSignedPhotoUrl = async (
  client: StorageClientLike | null,
  value: string | null | undefined,
  now: number = Date.now(),
): Promise<string | null> => {
  if (!value) return null;
  const path = storagePathFromValue(value);
  if (!path) return value; // local preview or foreign URL: show as-is

  const cached = cache.get(path);
  if (cached && signedUrlIsFresh(cached, now)) return cached.url;
  if (!client) return null;

  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    console.warn("Could not sign photo URL:", error);
    return null;
  }
  cache.set(path, { url: data.signedUrl, signedAt: now });
  return data.signedUrl;
};

/** Sign several values at once. Preserves order; an unsignable entry is null. */
export const getSignedPhotoUrls = async (
  client: StorageClientLike | null,
  values: Array<string | null | undefined>,
  now: number = Date.now(),
): Promise<Array<string | null>> => {
  const result: Array<string | null> = new Array(values.length).fill(null);
  const toSign: Array<{ index: number; path: string }> = [];

  values.forEach((value, index) => {
    if (!value) return;
    const path = storagePathFromValue(value);
    if (!path) {
      result[index] = value; // show local/foreign as-is
      return;
    }
    const cached = cache.get(path);
    if (cached && signedUrlIsFresh(cached, now)) {
      result[index] = cached.url;
    } else {
      toSign.push({ index, path });
    }
  });

  if (toSign.length === 0 || !client) return result;

  const { data, error } = await client.storage
    .from(BUCKET)
    .createSignedUrls(toSign.map((t) => t.path), SIGNED_URL_TTL_SECONDS);
  if (error || !data) {
    console.warn("Could not batch-sign photo URLs:", error);
    return result;
  }

  // createSignedUrls returns rows in the same order as the paths asked for.
  data.forEach((row, i) => {
    const target = toSign[i];
    if (!target) return;
    if (row.signedUrl) {
      result[target.index] = row.signedUrl;
      cache.set(target.path, { url: row.signedUrl, signedAt: now });
    }
  });
  return result;
};

/** For tests and sign-out: forget every cached signed URL. */
export const clearSignedPhotoCache = (): void => cache.clear();
