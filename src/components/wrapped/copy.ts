import type { WrappedStats } from "@/types/wrapped";
import type { WrappedTemplateCopy } from "@/types/admin";

/**
 * Every user-editable string and number for /wrapped lives here.
 * Edit this file to change the wording; no need to touch the slides.
 */

export const INTRO = {
  eyebrow: "Year in Review · {year}",
  headingBefore: "Ready to review ",
  headingEmphasis: "our {year}",
  hint: "Tap right to turn the page",
  mockHint: "Nothing collected yet, so here's a preview",
} as const;

/**
 * Default copy for every built-in slide, editable from /admin. Any field
 * left blank by the admin falls back to the matching value here. Heading
 * `emphasis` strings may contain `{token}` placeholders filled from live
 * stats, and the intro's `{year}` is the couple's own year — see src/utils/wrappedTemplate.ts for the token list per slide.
 */
export const WRAPPED_TEMPLATE_DEFAULTS: WrappedTemplateCopy = {
  soundtrack: "beside_you",
  intro: {
    eyebrow: INTRO.eyebrow,
    heading: { before: INTRO.headingBefore, emphasis: INTRO.headingEmphasis, after: "?" },
    hint: INTRO.hint,
    mockHint: INTRO.mockHint,
  },
  numbers: {
    eyebrow: "The Tally",
    heading: { before: "The numbers are ", emphasis: "in", after: "." },
    statLabels: {
      stamps: "Stamps collected",
      photos: "Photos taken",
      coupons: "Coupons redeemed",
      distance: "Ground covered",
    },
  },
  time: {
    eyebrow: "The Day, End To End",
    heading: { before: "You were out for ", emphasis: "{duration}", after: "." },
    firstStampLabel: "First stamp {time}",
    lastStampLabel: "Last stamp {time}",
    longestGapLabel: "Longest stretch between two stamps",
  },
  route: {
    eyebrow: "Where You Went",
    heading: { before: "You covered ", emphasis: "{distance} km", after: "." },
    checkpointsLabel: "Checkpoints on the route",
  },
  topMoment: {
    eyebrow: "Most photographed stop",
    heading: { before: "", emphasis: "{title}", after: "." },
    photosLabel: "{count} photos",
    caption: "The checkpoint you photographed most",
  },
  photoStats: {
    eyebrow: "Behind The Lens",
    heading: { before: "You could not stop ", emphasis: "pressing the button", after: "." },
    photosLabel: "Photos taken",
    stickersLabel: "Stickers stuck on",
    filterLabel: "Favourite filter: {filter}",
  },
  gallery: {
    eyebrow: "The Whole Roll",
    heading: { before: "You came home with ", emphasis: "{total} frames", after: "." },
    caption: "The day, frame by frame",
  },
  receipt: {
    title: "Your Special Day",
    subtitle: "Itemized receipt",
    photosLabel: "Photos",
    stickersLabel: "Stickers",
    distanceLabel: "Distance",
    timeOutLabel: "Time out",
    totalLabel: "Total",
    totalValue: "priceless",
    footer: "Thank you",
  },
  updatedAt: 0,
};

type Intro = WrappedTemplateCopy["intro"];

/** What the intro says where there's no year to put in it. */
const NO_YEAR = { eyebrow: "Your day, wrapped", emphasis: "our day" } as const;

/** The intro with the couple's year filled in. Lines without `{year}` are left
 *  exactly as they were written; with no year, the two default ones have words
 *  of their own and a couple's own line just goes without it. */
export const introWords = (intro: Intro, year: number | null): Intro => {
  const fill = (text: string): string => {
    if (!text.includes("{year}")) return text;
    if (year !== null) return text.split("{year}").join(String(year));
    if (text === INTRO.eyebrow) return NO_YEAR.eyebrow;
    if (text === INTRO.headingEmphasis) return NO_YEAR.emphasis;
    return text.replace(/\s*\{year\}/g, "");
  };
  const { before, emphasis, after } = intro.heading;
  return {
    ...intro,
    eyebrow: fill(intro.eyebrow),
    heading: { before: fill(before), emphasis: fill(emphasis), after: fill(after) },
  };
};

const OLD_FIXED_EYEBROW = "Year in Review · 2025";
const OLD_FIXED_EMPHASIS = "our 2025";

/**
 * Saving any Wrapped line stores all of them, so saves made before Dec 29 2026
 * hold the year that used to be typed in here. Those two aren't anyone's own
 * words: they go back to the default, which follows the couple's year.
 */
export const withoutOldDefaults = (intro: Partial<Intro> | undefined): Partial<Intro> | undefined => {
  if (!intro) return intro;
  return {
    ...intro,
    ...(intro.eyebrow === OLD_FIXED_EYEBROW ? { eyebrow: INTRO.eyebrow } : {}),
    ...(intro.heading?.emphasis === OLD_FIXED_EMPHASIS
      ? { heading: { ...intro.heading, emphasis: INTRO.headingEmphasis } }
      : {}),
  };
};

/**
 * Shown when nothing at all has been collected, so the page is never empty.
 * The coordinates trace a short loop around Klang so the route slide has
 * something to draw.
 */
export const MOCK_STATS: Omit<WrappedStats, "isMock" | "year"> = {
  stampsCollected: 6,
  stampsTotal: 6,
  firstStampAt: Date.parse("2026-05-01T09:00:00"),
  lastStampAt: Date.parse("2026-05-01T20:20:00"),
  spanMinutes: 680,
  longestGapMinutes: 150,
  distanceKm: 24.6,
  route: [
    { latitude: 3.1264, longitude: 101.4681 },
    { latitude: 3.1402, longitude: 101.4903 },
    { latitude: 3.1571, longitude: 101.5122 },
    { latitude: 3.1338, longitude: 101.5384 },
  ],
  photosTaken: 42,
  stickersPlaced: 118,
  favouriteFilter: "warm",
  topMoment: { title: "Late night", photoCount: 11, srcs: [] },
  // No real photos exist in the preview, so the gallery slide sits this one out.
  galleryPhotos: [],
  couponsRedeemed: 3,
  receiptItems: [
    { time: "9:00 AM", title: "Breakfast Quest" },
    { time: "11:30 AM", title: "Choc Waffle Run" },
    { time: "2:00 PM", title: "Corner café" },
    { time: "5:15 PM", title: "Golden Hour Detour" },
    { time: "8:20 PM", title: "The Long Way Home" },
  ],
};
