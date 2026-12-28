/**
 * Multiple, reusable date plans, as pure functions.
 *
 * A plan is a named (optionally dated) journey: which stops it uses and in
 * what order. Stops themselves stay a shared library (the built-in itinerary
 * plus custom_stamps), so a plan only holds references:
 *
 *   "default:<title>"  -> a built-in itinerary stop
 *   "custom:<id>"      -> a row in custom_stamps
 *
 * Progress and photos belong to one plan. The plan that existed before this
 * feature is the legacy plan: it keeps the old `${time}-${title}` stamp keys,
 * so the journey she already walked keeps its stamps. Every other plan's keys
 * are prefixed with its id, so reusing a plan on a new date starts fresh.
 *
 * Like coupleScope.ts this module is client-free, so datePlans.check.ts can
 * run it under plain `node`.
 */

import { stopBaseKey, type KeyedStop } from "./stopKey.ts";
import { byTimeOfDay } from "./stopTime.ts";

export const LEGACY_PLAN_ID = "original";
export const LEGACY_PLAN_NAME = "Original plan";

export type DatePlan = {
  id: string;
  name: string;
  /** YYYY-MM-DD, or null when the plan has no date yet. */
  date: string | null;
  /** Journey order: "default:<title>" | "custom:<id>". */
  stopOrder: string[];
  /** Titles of built-in stops this plan leaves out. */
  disabledDefaults: string[];
  /** "custom:<id>" stops this plan leaves out (other plans still use them). */
  excludedStops: string[];
  archived: boolean;
  /** Id of the plan this one was copied from, if any. */
  copiedFrom: string | null;
  createdAt: number;
  updatedAt: number;
};

/** The fields of a stop the journey builder reads and passes through. */
export type JourneyStop = {
  time: string;
  title: string;
  description: string;
  sprite: string;
  isActive: boolean;
  isPast: boolean;
  location?: { latitude: number; longitude: number; radius: number };
  /** A renamed custom stop's frozen progress key (see stopKey.ts). */
  stampKey?: string;
};

export type JourneyCustomStamp = {
  id: string;
  time: string;
  title: string;
  description: string;
  sprite: string;
  isPast: boolean;
  hidden?: boolean;
  location?: { latitude: number; longitude: number; radius: number };
  stampKey?: string;
};

const cleanName = (name: string): string => {
  const trimmed = (name ?? "").trim();
  if (!trimmed) throw new Error("A plan needs a name.");
  return trimmed;
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const cleanDate = (date: string | null | undefined): string | null => {
  if (date == null || date === "") return null;
  const match = DATE_RE.exec(date);
  if (!match) throw new Error("A plan's date must look like 2027-02-14.");
  const [, y, m, d] = match.map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    throw new Error("That date doesn't exist.");
  }
  return date;
};

const newId = (): string => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export const createPlan = (input: {
  name: string;
  date?: string | null;
  stopOrder?: string[];
  disabledDefaults?: string[];
  excludedStops?: string[];
  now?: number;
}): DatePlan => {
  const now = input.now ?? Date.now();
  return {
    id: newId(),
    name: cleanName(input.name),
    date: cleanDate(input.date),
    stopOrder: [...(input.stopOrder ?? [])],
    disabledDefaults: [...(input.disabledDefaults ?? [])],
    excludedStops: [...(input.excludedStops ?? [])],
    archived: false,
    copiedFrom: null,
    createdAt: now,
    updatedAt: now,
  };
};

/** Reuse a plan: same stops and order, new id, its own (empty) progress. */
export const duplicatePlan = (
  source: DatePlan,
  options: { name?: string; date?: string | null; now?: number } = {},
): DatePlan => {
  const copy = createPlan({
    name: options.name?.trim() ? options.name : `${source.name} (copy)`,
    date: options.date ?? null,
    stopOrder: source.stopOrder,
    disabledDefaults: source.disabledDefaults,
    excludedStops: source.excludedStops ?? [],
    now: options.now,
  });
  return { ...copy, copiedFrom: source.id };
};

export const renamePlan = (plan: DatePlan, name: string, now = Date.now()): DatePlan => ({
  ...plan,
  name: cleanName(name),
  updatedAt: now,
});

export const setPlanDate = (plan: DatePlan, date: string | null, now = Date.now()): DatePlan => ({
  ...plan,
  date: cleanDate(date),
  updatedAt: now,
});

export const setPlanStops = (
  plan: DatePlan,
  stops: { stopOrder?: string[]; disabledDefaults?: string[]; excludedStops?: string[] },
  now = Date.now(),
): DatePlan => ({
  ...plan,
  stopOrder: stops.stopOrder ? [...stops.stopOrder] : plan.stopOrder,
  disabledDefaults: stops.disabledDefaults ? [...stops.disabledDefaults] : plan.disabledDefaults,
  excludedStops: stops.excludedStops ? [...stops.excludedStops] : plan.excludedStops ?? [],
  updatedAt: now,
});

/** Archive keeps the plan and its history; it just leaves the open list. */
export const archivePlan = (plan: DatePlan, now = Date.now()): DatePlan => ({
  ...plan,
  archived: true,
  updatedAt: now,
});

export const unarchivePlan = (plan: DatePlan, now = Date.now()): DatePlan => ({
  ...plan,
  archived: false,
  updatedAt: now,
});

/**
 * The live plan: the chosen one if it exists and is open, otherwise the most
 * recently updated open plan, otherwise null.
 */
export const pickActivePlan = (plans: DatePlan[], activeId: string | null | undefined): DatePlan | null => {
  const open = plans.filter((p) => !p.archived);
  const chosen = activeId ? open.find((p) => p.id === activeId) : undefined;
  if (chosen) return chosen;
  if (open.length === 0) return null;
  return open.reduce((best, p) => (p.updatedAt > best.updatedAt ? p : best));
};

/** Dated plans by date, then undated by name, archived plans last. */
export const sortPlans = (plans: DatePlan[]): DatePlan[] => {
  const rank = (p: DatePlan) => (p.archived ? 2 : p.date ? 0 : 1);
  return [...plans].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
};

/** The stamps_progress / photo key for a stop within a plan. */
export const planProgressKey = (
  plan: Pick<DatePlan, "id"> | null | undefined,
  stop: KeyedStop,
): string => {
  const base = stopBaseKey(stop);
  return !plan || plan.id === LEGACY_PLAN_ID ? base : `${plan.id}:${base}`;
};

/** Strip the plan prefix from a key, if it carries this plan's prefix. */
export const baseKeyForPlan = (plan: Pick<DatePlan, "id"> | null | undefined, key: string): string | null => {
  if (!plan || plan.id === LEGACY_PLAN_ID) return keyBelongsToLegacy(key) ? key : null;
  const prefix = `${plan.id}:`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
};

/**
 * A legacy key is `${time}-${title}`. A plan key is `<id>:${time}-${title}`.
 * Times like "9:00 AM" contain a colon too, so a key is a plan key only when
 * the text before its first colon contains no space or dash and is followed
 * by something that itself looks like a time.
 */
const PLAN_KEY_RE = /^[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*:(?=\d{1,2}:\d{2})/;
const keyBelongsToLegacy = (key: string): boolean => {
  const match = PLAN_KEY_RE.exec(key);
  if (!match) return true;
  // "9:00 AM-Title" matches the id part as "9"; a real plan id is longer
  // than a clock hour, so treat a 1–2 digit prefix as a legacy time.
  return /^\d{1,2}:$/.test(match[0]);
};

export const progressRowsForPlan = <R extends { stamp_key: string }>(
  rows: R[],
  plan: Pick<DatePlan, "id"> | null | undefined,
): R[] => rows.filter((row) => baseKeyForPlan(plan, row.stamp_key) !== null);

/**
 * Build a plan's journey from the stop library. Shared by every place that
 * used to assemble the itinerary inline.
 */
export const buildJourney = <S extends JourneyStop>(input: {
  defaults: S[];
  customStamps: JourneyCustomStamp[];
  plan: (Pick<DatePlan, "stopOrder" | "disabledDefaults"> & { excludedStops?: string[] }) | null;
}): (S | JourneyStop)[] => {
  const order = input.plan?.stopOrder ?? [];
  const disabled = new Set(input.plan?.disabledDefaults ?? []);
  const excluded = new Set(input.plan?.excludedStops ?? []);
  const base = input.defaults.filter((s) => !disabled.has(s.title));
  const visibleCustom = input.customStamps.filter((s) => !s.hidden && !excluded.has(`custom:${s.id}`));
  const converted: JourneyStop[] = visibleCustom.map((s) => ({
    time: s.time,
    title: s.title,
    description: s.description,
    sprite: s.sprite,
    isActive: false,
    isPast: s.isPast,
    location: s.location,
    ...(s.stampKey ? { stampKey: s.stampKey } : {}),
  }));

  if (order.length > 0) {
    const baseByTitle = new Map(base.map((s) => [s.title, s]));
    const customById = new Map(visibleCustom.map((s, i) => [s.id, converted[i]]));
    const seen = new Set<string>();
    const journey: (S | JourneyStop)[] = [];
    for (const key of order) {
      if (seen.has(key)) continue;
      const found = key.startsWith("default:")
        ? baseByTitle.get(key.slice(8))
        : key.startsWith("custom:")
          ? customById.get(key.slice(7))
          : undefined;
      if (found) {
        journey.push(found);
        seen.add(key);
      }
    }
    for (const s of base) if (!seen.has(`default:${s.title}`)) journey.push(s);
    visibleCustom.forEach((s, i) => {
      if (!seen.has(`custom:${s.id}`)) journey.push(converted[i]);
    });
    return journey;
  }

  // No order yet: by time of day. Defaults first, then custom, de-duplicated
  // by time-title, is the order that settles ties. `my_drop_stops` in the
  // database does the same (sql/stop-order/).
  const byKey = new Map<string, S | JourneyStop>();
  for (const s of base) byKey.set(stopBaseKey(s), s);
  for (const s of converted) {
    const key = stopBaseKey(s);
    if (!byKey.has(key)) byKey.set(key, s);
  }
  return byTimeOfDay(Array.from(byKey.values()), (s) => s.time);
};

/** Today's single journey (admin settings), as the legacy plan. */
export const planFromLegacySettings = (
  settings: { stampOrder?: string[] | null; disabledDefaultStamps?: string[] | null },
  now = Date.now(),
): DatePlan => ({
  id: LEGACY_PLAN_ID,
  name: LEGACY_PLAN_NAME,
  date: null,
  stopOrder: [...(settings.stampOrder ?? [])],
  disabledDefaults: [...(settings.disabledDefaultStamps ?? [])],
  excludedStops: [],
  archived: false,
  copiedFrom: null,
  createdAt: now,
  updatedAt: now,
});

/** The plan list with the legacy plan always present (built from settings). */
export const withLegacyPlan = (
  plans: DatePlan[],
  settings: { stampOrder?: string[] | null; disabledDefaultStamps?: string[] | null },
  now = Date.now(),
): DatePlan[] => {
  const legacy = planFromLegacySettings(settings, 0);
  const stored = plans.find((p) => p.id === LEGACY_PLAN_ID);
  // The legacy plan's stops live in admin settings (where the stamps manager
  // has always written them); a stored row only adds name/date/archived.
  const merged: DatePlan = stored
    ? { ...stored, stopOrder: legacy.stopOrder, disabledDefaults: legacy.disabledDefaults }
    : { ...legacy, createdAt: now, updatedAt: 0 };
  return [merged, ...plans.filter((p) => p.id !== LEGACY_PLAN_ID)];
};
