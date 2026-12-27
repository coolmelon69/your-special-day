/**
 * The twelve pictures and six colours a couple can put on an item of its own.
 *
 * One drawing, two forms: `artMarkup` for an inline <svg>, and `artDataUri` for
 * places that want an <img src>, like the bag, where the sprite is an <img>.
 *
 * Both take plain strings and only ever pick from the lists below. The values
 * come out of a row the partner can write, so nothing in it reaches the markup.
 */

export const CUSTOM_ICONS = [
  "cup",
  "flower",
  "ticket",
  "cake",
  "note",
  "car",
  "blanket",
  "camera",
  "dice",
  "star",
  "letter",
  "umbrella",
] as const;
export type CustomIcon = (typeof CUSTOM_ICONS)[number];

export const CUSTOM_TINTS = ["lilac", "rose", "butter", "mint", "sky", "peach"] as const;
export type CustomTint = (typeof CUSTOM_TINTS)[number];

export const ICON_LABEL: Record<CustomIcon, string> = {
  cup: "Cup",
  flower: "Flower",
  ticket: "Movie ticket",
  cake: "Cake",
  note: "Music note",
  car: "Car",
  blanket: "Blanket",
  camera: "Camera",
  dice: "Dice",
  star: "Star",
  letter: "Letter",
  umbrella: "Umbrella",
};

/** `fill` colours the drawing, `plinth` is the pale square it stands on. */
export const TINTS: Record<CustomTint, { label: string; fill: string; plinth: string }> = {
  lilac: { label: "Lilac", fill: "hsl(270 50% 78%)", plinth: "hsl(270 45% 93%)" },
  rose: { label: "Rose", fill: "hsl(330 65% 79%)", plinth: "hsl(330 60% 94%)" },
  butter: { label: "Butter", fill: "hsl(44 88% 71%)", plinth: "hsl(46 80% 91%)" },
  mint: { label: "Mint", fill: "hsl(155 42% 69%)", plinth: "hsl(150 40% 91%)" },
  sky: { label: "Sky", fill: "hsl(208 62% 75%)", plinth: "hsl(208 60% 93%)" },
  peach: { label: "Peach", fill: "hsl(20 85% 77%)", plinth: "hsl(24 80% 93%)" },
};

/** On a 48 by 48 grid. "C" stands for the colour and "W" for white. */
const DRAWINGS: Record<CustomIcon, string> = {
  cup: '<path d="M10 18h24v12a9 9 0 0 1-9 9h-6a9 9 0 0 1-9-9z" fill="C"/><path d="M34 21h3a5 5 0 0 1 0 10h-3M17 12c-2-2.5 2-3.5 0-6M26 12c-2-2.5 2-3.5 0-6M8 43h28"/>',
  flower: '<path d="M24 26v17"/><path d="M24 38c5 0 9-2 10-7-6 0-10 2-10 7z" fill="W"/><g fill="C"><circle cx="24" cy="10" r="5.5"/><circle cx="31" cy="15" r="5.5"/><circle cx="28.5" cy="23" r="5.5"/><circle cx="19.5" cy="23" r="5.5"/><circle cx="17" cy="15" r="5.5"/></g><circle cx="24" cy="17" r="4.2" fill="W"/>',
  ticket: '<g transform="rotate(-12 24 24)"><path d="M7 15h34v6a3.5 3.5 0 0 0 0 7v6H7v-6a3.5 3.5 0 0 0 0-7z" fill="C"/><path d="M31 16v17" stroke-dasharray="2 4"/><path d="M15 21l9 3.5-9 3.500z" fill="W"/></g>',
  cake: '<path d="M8 24h32v16H8z" fill="C"/><path d="M8 25c0-4 3-7 6-7h20c3 0 6 3 6 7 0 3-4 4-5.5 1.5-1.5 3-6 3-7.5 0-1.5 3-5.5 3-7 0-1.5 3-5 3-6.5 0C12 29 8 28 8 25z" fill="W"/><path d="M24 18v-6"/><path d="M24 4c2.5 3 2.5 6 0 7.5-2.5-1.5-2.5-4.5 0-7.500z" fill="C"/><path d="M5 40h38"/>',
  note: '<path d="M18 35V11l20-4v24M18 18l20-4"/><ellipse cx="12.5" cy="35" rx="5.5" ry="4.5" fill="C"/><ellipse cx="32.5" cy="31" rx="5.5" ry="4.5" fill="C"/>',
  car: '<path d="M6 33v-8c0-2 1-3 3-3.500l4-1 4-7c.7-1.2 1.7-1.5 3-1.500h11c1.3 0 2.3.5 3 1.600l4 6.9 2.5.8c1.7.5 2.5 1.7 2.5 3.200V33z" fill="C"/><path d="M18 20.500l2.5-4.500h4v4.500zM28.5 16h2.500l2.5 4.500h-5z" fill="W"/><circle cx="15" cy="34" r="4.5" fill="W"/><circle cx="34" cy="34" r="4.5" fill="W"/>',
  blanket: '<rect x="7" y="11" width="34" height="9" rx="4.5" fill="C"/><rect x="7" y="20" width="34" height="9" rx="4.5" fill="W"/><rect x="7" y="29" width="34" height="9" rx="4.5" fill="C"/><path d="M13 38v5M20 38v5M28 38v5M35 38v5"/>',
  camera: '<rect x="6" y="15" width="36" height="24" rx="5" fill="C"/><path d="M16 15l3-5h10l3 5" fill="W"/><circle cx="24" cy="27" r="7.5" fill="W"/><circle cx="24" cy="27" r="3" fill="C"/><path d="M36 21h.1"/>',
  dice: '<g transform="rotate(-9 24 24)"><rect x="10" y="10" width="28" height="28" rx="7" fill="C"/><g stroke-width="5"><path d="M17.5 17.500h.01M30.5 17.500h.01M24 24h.01M17.5 30.500h.01M30.5 30.500h.01"/></g></g>',
  star: '<path d="M24 6l5.4 11.3 12.4 1.7-9.1 8.600L35 39.9 24 33.9 13 39.900l2.3-12.300L6.2 19l12.4-1.700z" fill="C"/>',
  letter: '<rect x="6" y="11" width="36" height="26" rx="4" fill="W"/><path d="M8 14l16 12 16-12"/><path d="M24 35c-4-2.5-6-4.5-6-7 0-3 4-4 6-1 2-3 6-2 6 1 0 2.5-2 4.5-6 7z" fill="C"/>',
  umbrella: '<path d="M24 7C13 7 6 15 6 25c3-3 6-3 9 0 3-3 6-3 9 0 3-3 6-3 9 0 3-3 6-3 9 0 0-10-7-18-18-18z" fill="C"/><path d="M24 7V4M24 25v13a4 4 0 0 0 8 0"/>',
};

/** Shared by the inline <svg> and the data URI, so the two can't drift apart. */
export const ART_ATTRS = {
  viewBox: "0 0 48 48",
  fill: "none",
  stroke: "#4a3a5c",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export const iconOf = (icon: unknown): CustomIcon =>
  (CUSTOM_ICONS as readonly unknown[]).includes(icon) ? (icon as CustomIcon) : "star";

export const tintOf = (tint: unknown): CustomTint =>
  (CUSTOM_TINTS as readonly unknown[]).includes(tint) ? (tint as CustomTint) : "lilac";

/** What goes inside the <svg>. */
export const artMarkup = (icon: unknown, tint: unknown): string =>
  DRAWINGS[iconOf(icon)].split('"C"').join(`"${TINTS[tintOf(tint)].fill}"`).split('"W"').join('"#fff"');

export const artDataUri = (icon: unknown, tint: unknown): string => {
  const a = ART_ATTRS;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="${a.viewBox}" fill="${a.fill}" ` +
    `stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-linecap="${a.strokeLinecap}" ` +
    `stroke-linejoin="${a.strokeLinejoin}">${artMarkup(icon, tint)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
