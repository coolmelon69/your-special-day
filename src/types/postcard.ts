/**
 * Shapes for the diary's postcard designs. No logic, and no React or Supabase
 * imports: `postcardDesigns.ts` and `postcardPhoto.ts` have to run under plain
 * `node` for their check files.
 */

/** What can be written or shown on a card. */
export type BoxKey = "message" | "to" | "date" | "photo" | "title";

/** Left, top, width, height, each a percentage of the card. */
export type Box = [number, number, number, number];

export type PostcardFont = "hand" | "script" | "serif" | "type";

/** One face of a card: drawn art or a picture, and where things go on it. */
export interface PostcardSide {
  /** Key into POSTCARD_ART, for designs that ship with the app. */
  art?: string;
  /** Viewable URL of a flattened photo. */
  image?: string;
  boxes: Partial<Record<BoxKey, Box>>;
  /** Paper colour laid under a box, to hide what is printed there. */
  cover?: Partial<Record<BoxKey, string>>;
}

export interface PostcardDesign {
  /** What `diary_entries.design` stores: a preset key, or a postcard_designs id. */
  key: string;
  name: string;
  /** Only the ratio matters. */
  width: number;
  height: number;
  font: PostcardFont;
  ink: string;
  front: PostcardSide;
  back: PostcardSide;
  /** True for the designs that ship with the app. */
  preset: boolean;
  /** Offered to every couple. */
  shared: boolean;
  /** Added by the signed-in person, so they may retire it. */
  mine: boolean;
  /** No longer offered, but entries sent in it keep it. */
  retired: boolean;
}

/** The `layout` column: how a design made from a photo is written on. */
export interface PostcardLayout {
  boxes: Partial<Record<BoxKey, Box>>;
  cover: Partial<Record<BoxKey, string>>;
  font: PostcardFont;
  ink: string;
}

/** `postcard_designs` as Postgres returns it. */
export interface PostcardDesignRow {
  id: string;
  created_by: string;
  name: string;
  shared: boolean;
  width: number;
  height: number;
  front_path: string | null;
  back_path: string | null;
  layout: unknown;
  created_at: string;
  retired_at: string | null;
}

/** A point on a photo, 0 to 1 across and down. */
export type Point = [number, number];

/** Top left, top right, bottom right, bottom left. */
export type Corners = [Point, Point, Point, Point];
