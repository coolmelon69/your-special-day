/**
 * Cafe photos from the private stamp-photos bucket.
 *
 * cafe_places.photo_url holds either an old public URL (rows saved before the
 * bucket went private on Dec 20) or a bare object path (uploads since). Neither
 * works as an <img src> any more, so the cafe pages sign it at render time with
 * the same helper the rest of the app uses. No Supabase import here, so
 * cafePhoto.check.ts runs under plain node.
 */
import { getSignedPhotoUrl } from "./signedPhoto.ts";

type SignClient = Parameters<typeof getSignedPhotoUrl>[0];

export interface CafePhotoAttribution {
  name: string;
  uri: string | null;
}

export interface CafePhotoView {
  src: string | null;
  /** Google contributor credits; only when Google's photo is the one shown. */
  credits: CafePhotoAttribution[];
}

/** Sign a stored cafe photo value. null when there is none or it can't be signed. */
export const signCafePhoto = (client: SignClient, stored: string | null | undefined) =>
  getSignedPhotoUrl(client, stored ?? null);

/**
 * What the cafe page shows. Your own upload always wins and is shown only
 * through its signed URL: while signing (`signed` undefined) or if it failed
 * (null), nothing is shown rather than a broken image. Google only fills the
 * gap when the place has no photo of its own.
 */
export const cafePhotoView = ({
  stored,
  signed,
  google,
}: {
  stored: string | null | undefined;
  signed: string | null | undefined;
  google: { uri: string; attributions: CafePhotoAttribution[] } | null | undefined;
}): CafePhotoView => {
  if (stored) return { src: signed ?? null, credits: [] };
  if (google?.uri) return { src: google.uri, credits: google.attributions ?? [] };
  return { src: null, credits: [] };
};
