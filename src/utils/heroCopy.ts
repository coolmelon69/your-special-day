/**
 * The words at the top of the main page, the line on the coupon page and the
 * date on the memory book's receipt, editable in Admin → Home page.
 *
 * Each couple has its own, in `couple_hero_copy` (null or no row = the
 * original words below). Whoever set up the couple writes it and both of them
 * read it. No other couple is affected, and signed-out visitors see the
 * original words, so those have to fit anyone.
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
  /** Last line of the coupon page's opening. "" hides it. */
  coupons: string;
  /** Under the shop name on the memory book's receipt. "" hides it. */
  bookDate: string;
};

export const HERO_DEFAULTS: HeroCopy = {
  eyebrow: "Today's issue",
  heading: "Plan your day together.",
  pink: "together",
  intro:
    "The stops we're making, the photos we take and the coupons you can cash in are all here. Start at the top and work your way down the day.",
  coupons: "Tap a coupon to use it and your partner will see it.",
  bookDate: "",
};

export const HERO_LIMITS: Record<keyof HeroCopy, number> = {
  eyebrow: 40,
  heading: 120,
  pink: 60,
  intro: 300,
  coupons: 160,
  bookDate: 40,
};

const FIELDS = Object.keys(HERO_DEFAULTS) as (keyof HeroCopy)[];

const isOriginal = (copy: HeroCopy): boolean =>
  FIELDS.every((field) => copy[field] === HERO_DEFAULTS[field]);

/** This couple has written at least one of these lines itself. */
export const isPersonalised = (copy: HeroCopy): boolean => !isOriginal(copy);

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

/** The headline's first sentence, as the browser tab shows it. A couple who
 *  hasn't written one gets the site's name alone. */
export const heroPageTitle = (copy: HeroCopy): string => {
  if (copy.heading === HERO_DEFAULTS.heading) return SITE_NAME;
  const sentence = copy.heading.match(/^(.+?)[.!?…]+(?=\s|$)/u)?.[1] ?? copy.heading;
  const chars = Array.from(sentence);
  const short = chars.length > TITLE_LIMIT ? `${chars.slice(0, TITLE_LIMIT - 1).join("").trim()}…` : sentence;
  return `${short} - ${SITE_NAME}`;
};

const DEFAULT_DESCRIPTION =
  "Plan your day together and keep the stops, photos and coupons in one place.";

/** What search results and link previews say about the page. */
export const heroDescription = (copy: HeroCopy): string =>
  copy.heading === HERO_DEFAULTS.heading && copy.intro === HERO_DEFAULTS.intro
    ? DEFAULT_DESCRIPTION
    : copy.intro || copy.heading;

/* ── remembered per account on this device, so old words never flash first ─ */

const cacheKey = (userId: string): string => `home-hero-copy:${userId}`;
type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/** The words this account saw last here, or null if it has never loaded them. */
export const readCachedHero = (storage: Storage | null, userId: string): HeroCopy | null => {
  try {
    const raw = storage?.getItem(cacheKey(userId));
    return raw ? resolveHeroCopy(JSON.parse(raw).saved) : null;
  } catch {
    return null;
  }
};

export const writeCachedHero = (storage: Storage | null, userId: string, saved: unknown): void => {
  try {
    storage?.setItem(cacheKey(userId), JSON.stringify({ saved: saved ?? null }));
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string): any;
};

export type HeroLoad =
  | { ok: true; saved: unknown }
  | { ok: false; reason: "not-set-up" | "failed" };
export type HeroSave =
  | { ok: true }
  | { ok: false; reason: "not-set-up" | "not-allowed" | "signed-out" | "failed" };

const TIMEOUT_MS = 10_000;
/** Postgres / PostgREST codes for "the table or function isn't there yet". */
const NOT_SET_UP = ["42P01", "42883", "PGRST202", "PGRST205"];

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

/** The signed-in account's header. The server picks whose words those are. */
export const loadHeroCopy = async (db: HeroDb | null, ms = TIMEOUT_MS): Promise<HeroLoad> => {
  if (!db) return { ok: false, reason: "failed" };
  const reply = await withTimeout(db.rpc("my_hero_copy"), ms);
  if (!reply) return { ok: false, reason: "failed" };
  if (reply.error) {
    return { ok: false, reason: NOT_SET_UP.includes(reply.error.code ?? "") ? "not-set-up" : "failed" };
  }
  return { ok: true, saved: reply.data ?? null };
};

/** Saves the header for the couple `userId` set up, and for nobody else. */
export const saveHeroCopy = async (
  db: HeroDb | null,
  userId: string | null,
  value: HeroCopy | null,
  ms = TIMEOUT_MS
): Promise<HeroSave> => {
  if (!userId) return { ok: false, reason: "signed-out" };
  if (!db) return { ok: false, reason: "failed" };
  const reply = await withTimeout(
    db
      .from("couple_hero_copy")
      .upsert(
        { owner_id: userId, content: value, updated_at: new Date().toISOString() },
        { onConflict: "owner_id" }
      )
      .select("owner_id"),
    ms
  );
  if (!reply) return { ok: false, reason: "failed" };
  if (reply.error) {
    const code = reply.error.code ?? "";
    if (code === "42501") return { ok: false, reason: "not-allowed" };
    return { ok: false, reason: NOT_SET_UP.includes(code) ? "not-set-up" : "failed" };
  }
  if (!(reply.data as unknown[] | null)?.length) return { ok: false, reason: "not-allowed" };
  return { ok: true };
};
