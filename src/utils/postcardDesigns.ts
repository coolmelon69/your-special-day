/**
 * The diary's postcard designs, as pure functions: which ones there are, what
 * an entry's stored key means, and where words go on a card. No React and no
 * Supabase, so `postcardDesigns.check.ts` runs the real thing under `node`.
 *
 * The rule everything leans on: a design that can't be found is `null`, and
 * null is the plain page. Old entries, a card whose maker left, and a picture
 * that won't load all land there, so no entry ever becomes unreadable.
 */
import type {
  Box, BoxKey, PostcardDesign, PostcardDesignRow, PostcardFont, PostcardLayout, PostcardSide,
} from "../types/postcard.ts";

/** The picker's name for "no card". Saved as null, never as this word. */
export const PLAIN = "plain";

/** Must match the check on postcard_designs.name. */
export const MAX_DESIGN_NAME = 24;

/** Must match the check on diary_entries.design. */
const KEY = /^[a-z0-9-]{1,40}$/;

const preset = (
  key: string, name: string, width: number, height: number, font: PostcardFont, ink: string,
  front: PostcardSide["boxes"], back: PostcardSide["boxes"],
): PostcardDesign => ({
  key, name, width, height, font, ink,
  front: { art: `${key}-front`, boxes: front },
  back: { art: `${key}-back`, boxes: back },
  preset: true, shared: true, mine: false, retired: false,
});

export const PRESETS: readonly PostcardDesign[] = [
  preset("seaside", "Seaside", 600, 400, "hand", "#13323c", {},
    { message: [5, 9, 53, 83], to: [65.5, 49.5, 29, 20], date: [65.5, 69.5, 29, 10] }),
  preset("airmail", "Air mail", 600, 400, "type", "#23407f", { to: [29, 54.5, 46, 22] },
    { message: [7, 12, 79, 67], date: [7, 81, 60, 9] }),
  preset("bunga-raya", "Bunga raya", 400, 560, "hand", "#8f1233", {},
    { message: [9, 7, 82, 69], to: [9, 78, 52, 11], date: [9, 89, 52, 6] }),
  preset("night-drive", "Night drive", 400, 560, "hand", "#fff0c2", {},
    { message: [9, 17, 82, 57], to: [9, 75, 60, 10], date: [9, 6, 55, 6] }),
  preset("your-photo", "Your photo", 500, 600, "hand", "#3a2b4f", { photo: [6, 5, 88, 73.4], title: [6, 80, 88, 15] },
    { message: [8, 15, 84, 67], to: [8, 84, 60, 11], date: [8, 5, 60, 6] }),
];

export const INKS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "#2b2140", label: "Dark" },
  { value: "#1f5d4e", label: "Green" },
  { value: "#a02b4a", label: "Red" },
  { value: "#ffffff", label: "White" },
];

export const FONTS: Record<PostcardFont, { label: string; family: string }> = {
  hand: { label: "Handwritten", family: "var(--font-hand)" },
  script: { label: "Script", family: "var(--font-script)" },
  serif: { label: "Serif", family: "var(--font-serif)" },
  type: { label: "Typewriter", family: "var(--font-mono)" },
};

export const BOX_NAMES: Record<BoxKey, string> = {
  message: "Message", to: "Names", date: "Date", photo: "Photo", title: "Title",
};
/** What can be placed on a photographed writing side. */
export const PLACEABLE: readonly BoxKey[] = ["message", "to", "date", "photo"];

// ---------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------

const MIN_W = 5;
const MIN_H = 3;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? v : or);

const cleanBox = (v: unknown): Box | null => {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const w = clamp(num(v[2], 50), MIN_W, 100);
  const h = clamp(num(v[3], 50), MIN_H, 100);
  return [clamp(num(v[0], 0), 0, 100 - w), clamp(num(v[1], 0), 0, 100 - h), w, h];
};

/** Where the writing goes when a card says nothing about it. */
const stockBoxes = (wide: boolean): PostcardLayout["boxes"] =>
  wide
    ? { message: [5, 9, 53, 82], to: [65, 52, 30, 20], date: [65, 72, 30, 10] }
    : { message: [9, 7, 82, 71], to: [9, 82, 60, 11], date: [9, 93, 60, 5] };

/**
 * A layout that is safe to draw, whatever the column held. It can come from a
 * partner or, for a shared card, from another account, so nothing in it reaches
 * a style without being checked: unknown boxes, fonts and colours are dropped.
 */
export const cleanLayout = (raw: unknown, wide = true): PostcardLayout => {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const from = (o.boxes && typeof o.boxes === "object" ? o.boxes : {}) as Record<string, unknown>;
  const cov = (o.cover && typeof o.cover === "object" ? o.cover : {}) as Record<string, unknown>;

  const boxes: PostcardLayout["boxes"] = {};
  const cover: PostcardLayout["cover"] = {};
  for (const key of PLACEABLE) {
    const box = cleanBox(from[key]);
    if (!box) continue;
    boxes[key] = box;
    const paper = cov[key];
    if (typeof paper === "string" && /^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/.test(paper)) cover[key] = paper;
  }
  if (!boxes.message) boxes.message = stockBoxes(wide).message;

  return {
    boxes,
    cover,
    font: typeof o.font === "string" && Object.keys(FONTS).includes(o.font) ? (o.font as PostcardFont) : "hand",
    ink: typeof o.ink === "string" && /^#[0-9a-f]{6}$/.test(o.ink) ? o.ink : INKS[0].value,
  };
};

// ---------------------------------------------------------------------------
// Designs made from a photo
// ---------------------------------------------------------------------------

/** Put a photo design together. A missing side gets plain stock, and a stock
 *  front carries the entry's own photo and title. */
export const buildPhotoDesign = (
  base: Pick<PostcardDesign, "key" | "name" | "width" | "height" | "shared" | "mine" | "retired">,
  images: { front: string | null; back: string | null },
  layout: PostcardLayout,
): PostcardDesign => {
  const wide = base.width >= base.height;
  return {
    ...base,
    font: layout.font,
    ink: layout.ink,
    preset: false,
    front: images.front
      ? { image: images.front, boxes: {} }
      : {
          art: "stock-front",
          boxes: wide ? { photo: [4, 6, 92, 70], title: [4, 78, 92, 18] } : { photo: [6, 5, 88, 74], title: [6, 81, 88, 15] },
        },
    back: images.back
      ? { image: images.back, boxes: layout.boxes, cover: layout.cover }
      : { art: wide ? "stock-back-wide" : "stock-back-tall", boxes: stockBoxes(wide) },
  };
};

/** A saved row, ready to draw, or null when a picture it needs didn't load. */
export const designFromRow = (
  row: PostcardDesignRow,
  currentUserId: string | null,
  urls: { front: string | null; back: string | null },
): PostcardDesign | null => {
  if (!row || (!row.front_path && !row.back_path)) return null;
  if ((row.front_path && !urls.front) || (row.back_path && !urls.back)) return null;
  const width = Math.max(1, num(row.width, 600));
  const height = Math.max(1, num(row.height, 400));
  return buildPhotoDesign(
    {
      key: row.id, name: row.name, width, height,
      shared: !!row.shared, mine: !!currentUserId && row.created_by === currentUserId, retired: !!row.retired_at,
    },
    { front: row.front_path ? urls.front : null, back: row.back_path ? urls.back : null },
    cleanLayout(row.layout, width >= height),
  );
};

// ---------------------------------------------------------------------------
// Choosing
// ---------------------------------------------------------------------------

/** What an entry's stored key means. Null is the plain page. */
export const findDesign = (key: string | null | undefined, photoDesigns: readonly PostcardDesign[]): PostcardDesign | null => {
  if (!key || key === PLAIN) return null;
  return photoDesigns.find((d) => d.key === key) ?? PRESETS.find((d) => d.key === key) ?? null;
};

/** What to store for a pick. Null for the plain page or a key the table would refuse. */
export const designToSave = (key: string | null | undefined): string | null =>
  key && key !== PLAIN && KEY.test(key) ? key : null;

/**
 * The cards on offer: your own first, then the built-in ones, minus the ones
 * switched off. `current` is the card an entry being rewritten already has, and
 * it stays on offer so opening an entry never quietly changes its card.
 */
export const pickerDesigns = (
  photoDesigns: readonly PostcardDesign[],
  hidden: readonly string[],
  current: string | null = null,
): PostcardDesign[] =>
  [...photoDesigns, ...PRESETS].filter((d) => d.key === current || (!d.retired && !hidden.includes(d.key)));

/** Why this card can't be sent yet, or null when it can. */
export const designProblem = (design: PostcardDesign | null, photoCount: number): string | null =>
  design?.key === "your-photo" && photoCount === 0 ? "That card needs a photo. Go back and add one, or pick another card." : null;

/** Which photo sits on the card, and which are shown under it. */
export const cardPhotos = (design: PostcardDesign | null, photos: readonly string[]): { onCard: string | null; below: string[] } => {
  const spot = !!design && (!!design.front.boxes.photo || !!design.back.boxes.photo);
  return spot && photos.length > 0 ? { onCard: photos[0], below: photos.slice(1) } : { onCard: null, below: [...photos] };
};

/** Whether a new card can be added, and what to say if not. */
export const saveProblem = (name: string, hasSide: boolean): string | null => {
  if (!hasSide) return "Add a photo of at least one side first.";
  const n = name.trim().length;
  if (n === 0) return "Give it a name first.";
  if (n > MAX_DESIGN_NAME) return `Keep the name to ${MAX_DESIGN_NAME} characters.`;
  return null;
};

// ---------------------------------------------------------------------------
// Words on the card
// ---------------------------------------------------------------------------

/** Who the card is to and from. `names` maps user id to name, and holds only the
 *  two of you, so "the other one" is whoever isn't the author. */
export const cardNames = (authorId: string | null, names: Readonly<Record<string, string>>): { to: string; from: string } => {
  const other = Object.keys(names).find((id) => id !== authorId);
  return {
    to: (other && names[other]) || "you",
    from: (authorId && names[authorId]) || "me",
  };
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "27 Dec 2026", read field by field so no time zone can move the day. */
export const cardDate = (entryDate: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entryDate ?? "");
  return m && MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : entryDate ?? "";
};

/** Lettering size for the names and date, in hundredths of the card's width.
 *  Fits the line's height and the longest text. Past the smallest readable
 *  size the text is cut with an ellipsis instead. */
export const lineSize = (box: Box, ratio: number, lines: number, longest: string): number => {
  const line = box[3] / ratio / lines;
  return Number(clamp(Math.min(4.7, line * 0.68, box[2] / (0.62 * Math.max(1, longest.length))), 2.6, 4.7).toFixed(2));
};
