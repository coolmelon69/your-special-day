/**
 * How many chapters Wrapped plays, so the home page can say it.
 *
 * Import-free, so wrappedChapters.check.ts can run it under plain node. That
 * check also keeps this list in step with the slides in WrappedPage.tsx.
 */
export const BUILT_IN_CHAPTERS = [
  "intro", "numbers", "time", "route", "top-moment", "gallery", "photo-stats", "receipt", "share",
] as const;

/** The gallery only plays when there are photos; a couple's own slides are extra. */
export const chapterCount = (hasPhotos: boolean, ownSlides: number): number =>
  BUILT_IN_CHAPTERS.length - (hasPhotos ? 0 : 1) + ownSlides;
