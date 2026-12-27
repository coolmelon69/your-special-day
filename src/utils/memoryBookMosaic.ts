/**
 * Layout rules for a stop's photo panel on the desktop Memory Book grid.
 * Client-free, so memoryBookGrid.check.ts can import it under plain node.
 */

export type MosaicVariant = "one" | "two" | "three" | "many";

export type MosaicLayout = {
  variant: MosaicVariant;
  /** Photos drawn as tiles. */
  shown: number;
  /** Photos left out, counted on the last tile as "+N". */
  hidden: number;
};

const MAX_TILES = 4;

/** 1 fills the panel, 2 split it, 3 = big + two, 4+ = big + three with "+N". */
export const mosaicLayout = (count: number): MosaicLayout => {
  const n = Math.max(0, Math.floor(count));
  const variant: MosaicVariant = n >= MAX_TILES ? "many" : n === 3 ? "three" : n === 2 ? "two" : "one";
  const shown = Math.min(n, MAX_TILES);
  return { variant, shown, hidden: n - shown };
};

/** Previous / next inside one stop, stopping at either end. */
export const stepPhotoIndex = (index: number, delta: number, total: number): number =>
  Math.min(Math.max(index + delta, 0), Math.max(total - 1, 0));
