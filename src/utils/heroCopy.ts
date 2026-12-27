/**
 * The words at the top of the main page, editable in Admin → Home page.
 *
 * Stored as `global_admin_settings.hero_copy` (null = the original words
 * below). Everyone can read it; only the pair owner can change it.
 *
 * Deliberately free of imports so `heroCopy.check.ts` runs under plain node.
 */

export type HeroCopy = {
  /** Small line above the headline. "" hides it. */
  eyebrow: string;
  /** The big headline. Never empty. */
  heading: string;
  /** The words in the headline shown in rose italic. "" means none. */
  pink: string;
  /** Text underneath. "" hides it. */
  intro: string;
};

export const HERO_DEFAULTS: HeroCopy = {
  eyebrow: "Today's issue",
  heading: "Happy birthday, Mochi. Your whole day is in one place.",
  pink: "Mochi",
  intro:
    "The stops we're making, the photos we take and the coupons you can cash in are all here. Start at the top and work your way down the day.",
};

export const HERO_LIMITS: Record<keyof HeroCopy, number> = {
  eyebrow: 40,
  heading: 120,
  pink: 60,
  intro: 300,
};

const FIELDS = Object.keys(HERO_DEFAULTS) as (keyof HeroCopy)[];

const isOriginal = (copy: HeroCopy): boolean =>
  FIELDS.every((field) => copy[field] === HERO_DEFAULTS[field]);

/** One line, no doubled or odd spaces. */
const tidy = (text: string): string => text.normalize("NFC").replace(/\s+/gu, " ").trim();

/** Saved words over the originals. Missing or broken fields fall back; a field
 *  cleared on purpose stays cleared, except the headline. */
export const resolveHeroCopy = (saved: unknown): HeroCopy => {
  const from = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const copy = { ...HERO_DEFAULTS };
  for (const field of FIELDS) {
    const value = from[field];
    if (typeof value === "string") copy[field] = tidy(value);
  }
  if (!copy.heading) copy.heading = HERO_DEFAULTS.heading;
  return copy;
};

export type CleanHero = { ok: true; value: HeroCopy | null } | { ok: false };

/** What to store for this draft: null when it matches the original words. */
export const cleanHeroForSave = (draft: HeroCopy): CleanHero => {
  const value = { ...draft };
  for (const field of FIELDS) {
    value[field] = Array.from(tidy(draft[field])).slice(0, HERO_LIMITS[field]).join("").trim();
  }
  if (!value.heading) return { ok: false };
  return { ok: true, value: isOriginal(value) ? null : value };
};

/* ── the headline ───────────────────────────────────────────────────────── */

export type HeadingPart = { kind: "plain" | "pink" | "dot"; text: string };

const isWordChar = (char: string | undefined): boolean => !!char && /[\p{L}\p{N}]/u.test(char);

/** Where the pink words sit: the first whole-word match, else the first match. */
const findPink = (heading: string, pink: string): { start: number; end: number } | null => {
  const words = tidy(pink);
  if (!words) return null;
  const pattern = words.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/['’]/g, "['’]");
  let first: { start: number; end: number } | null = null;
  for (const match of heading.matchAll(new RegExp(pattern, "giu"))) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const before = Array.from(heading.slice(0, start)).pop();
    const after = Array.from(heading.slice(end))[0];
    if (!isWordChar(before) && !isWordChar(after)) return { start, end };
    first ??= { start, end };
  }
  return first;
};

/** Splits the headline into plain text, the pink words, and the rose full stop. */
export const splitHeading = (heading: string, pink: string): HeadingPart[] => {
  const found = findPink(heading, pink);
  const parts: HeadingPart[] = [];
  const add = (kind: HeadingPart["kind"], text: string) => {
    if (text) parts.push({ kind, text });
  };

  const tail = found ? heading.slice(found.end) : heading;
  const hasDot = /(^|[^.])\.$/u.test(tail);
  if (found) {
    add("plain", heading.slice(0, found.start));
    add("pink", heading.slice(found.start, found.end));
  }
  add("plain", hasDot ? tail.slice(0, -1) : tail);
  if (hasDot) add("dot", ".");
  return parts;
};

/** The admin typed pink words that aren't in the headline. */
export const pinkIsMissing = (heading: string, pink: string): boolean =>
  !!tidy(pink) && !findPink(tidy(heading), pink);

/* ── browser tab and description ────────────────────────────────────────── */

const SITE_NAME = "Your Special Day";
const TITLE_LIMIT = 60;

/** The headline's first sentence, as the browser tab shows it. */
export const heroPageTitle = (copy: HeroCopy): string => {
  const sentence = copy.heading.match(/^(.+?)[.!?…]+(?=\s|$)/u)?.[1] ?? copy.heading;
  const chars = Array.from(sentence);
  const short = chars.length > TITLE_LIMIT ? `${chars.slice(0, TITLE_LIMIT - 1).join("").trim()}…` : sentence;
  return `${short} - ${SITE_NAME}`;
};

const DEFAULT_DESCRIPTION =
  "Mochi's whole day in one place: the itinerary, the photos and the coupons to cash in.";

/** What search results and link previews say about the page. */
export const heroDescription = (copy: HeroCopy): string =>
  isOriginal(copy) ? DEFAULT_DESCRIPTION : copy.intro || copy.heading;

/* ── remembered on this device, so old words never flash first ──────────── */

const CACHE_KEY = "home-hero-copy";
type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/** The words this device saw last, or null if it has never loaded them. */
export const readCachedHero = (storage: Storage): HeroCopy | null => {
  try {
    const raw = storage.getItem(CACHE_KEY);
    return raw ? resolveHeroCopy(JSON.parse(raw).saved) : null;
  } catch {
    return null;
  }
};

export const writeCachedHero = (storage: Storage, saved: unknown): void => {
  try {
    storage.setItem(CACHE_KEY, JSON.stringify({ saved: saved ?? null }));
  } catch {
    // Storage blocked or full: the page still works, it just loads each time.
  }
};

/* ── Supabase ───────────────────────────────────────────────────────────── */

type Reply = { data: unknown; error: { code?: string; message?: string } | null };
type HeroDb = {
  // The Supabase client, passed in so this file stays import-free.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
};

export type HeroLoad =
  | { ok: true; saved: unknown }
  | { ok: false; reason: "not-set-up" | "failed" };
export type HeroSave = { ok: true } | { ok: false; reason: "not-set-up" | "not-owner" | "failed" };

const TIMEOUT_MS = 10_000;
/** Postgres / PostgREST codes for "the hero_copy column isn't there yet". */
const NOT_SET_UP = ["42703", "PGRST204", "PGRST205"];

const withTimeout = async (query: PromiseLike<Reply>, ms: number): Promise<Reply | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      query,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const loadHeroCopy = async (db: HeroDb | null, ms = TIMEOUT_MS): Promise<HeroLoad> => {
  if (!db) return { ok: false, reason: "failed" };
  const reply = await withTimeout(
    db.from("global_admin_settings").select("hero_copy").eq("id", "global"),
    ms
  );
  if (!reply) return { ok: false, reason: "failed" };
  if (reply.error) {
    return { ok: false, reason: NOT_SET_UP.includes(reply.error.code ?? "") ? "not-set-up" : "failed" };
  }
  const row = (reply.data as { hero_copy: unknown }[] | null)?.[0];
  return { ok: true, saved: row?.hero_copy ?? null };
};

/**
 * Writes only the header words. Never goes through `updateAdminSettings`,
 * which resends the site lock and the other switches from this device.
 */
export const saveHeroCopy = async (
  db: HeroDb | null,
  value: HeroCopy | null,
  ms = TIMEOUT_MS
): Promise<HeroSave> => {
  if (!db) return { ok: false, reason: "failed" };
  const reply = await withTimeout(
    db
      .from("global_admin_settings")
      .update({ hero_copy: value, updated_at: new Date().toISOString() })
      .eq("id", "global")
      .select("hero_copy"),
    ms
  );
  if (!reply) return { ok: false, reason: "failed" };
  if (reply.error) {
    const code = reply.error.code ?? "";
    if (code === "42501") return { ok: false, reason: "not-owner" };
    return { ok: false, reason: NOT_SET_UP.includes(code) ? "not-set-up" : "failed" };
  }
  // The security rules refuse a write by matching no rows, without an error.
  if (!(reply.data as unknown[] | null)?.length) return { ok: false, reason: "not-owner" };
  return { ok: true };
};
