/**
 * What the café pages show while there are no lists to show: a sample guide for
 * a visitor, an honest "couldn't load" when the lists don't come, and never an
 * endless loader. Import-free, so cafeGuide.check.ts can run it under plain node.
 */

export type CafeView = "loading" | "signed-out" | "failed" | "ready";

/** How long a page says "loading" before it says the lists aren't coming. */
export const CAFE_PATIENCE_MS = 8000;

export const cafeView = (state: {
  /** We've heard whether anyone is signed in. */
  known: boolean;
  signedIn: boolean;
  /** The lists are here, even if a later refresh failed. */
  loaded: boolean;
  failed: boolean;
  tookTooLong: boolean;
}): CafeView => {
  if (state.known && !state.signedIn) return "signed-out";
  if (state.loaded) return "ready";
  return state.failed || state.tookTooLong ? "failed" : "loading";
};

/** Made-up lists and places, for someone who isn't signed in. */
export const SAMPLE_LISTS = [
  { icon: "☕", name: "Coffee", tried: 5, toGo: 3, winner: "Corner café", score: 4.7 },
  { icon: "🍟", name: "Fish and chips", tried: 4, toGo: 2, winner: "The harbour hatch", score: 4.5 },
  { icon: "🍵", name: "Matcha", tried: 3, toGo: 6, winner: "The green room", score: 4.2 },
] as const;
