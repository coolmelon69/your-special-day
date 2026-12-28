/**
 * Which page the home gallery shows.
 *
 * Client-free, so galleryView.check.ts can run it under plain node.
 */

/** How the signed-in account's own photos are coming along from the cloud. */
export type PhotosState = "loading" | "ready" | "failed";

/** "sample" is only for someone who isn't signed in. */
export type GalleryView = "sample" | "own" | "loading" | "empty" | "failed";

export const galleryView = (signedIn: boolean, photoCount: number, state: PhotosState): GalleryView => {
  if (!signedIn) return "sample";
  if (photoCount > 0) return "own";
  return state === "ready" ? "empty" : state;
};
