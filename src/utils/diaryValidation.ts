/**
 * The diary's rules, as pure functions. No React, no Supabase, no imports
 * beyond `../types/diary` — this module has to run under plain `node` so
 * `diaryValidation.check.ts` can exercise the real functions rather than a copy
 * of them. Same split, same reason, as `coupleScope.ts` / `coupleScope.check.ts`.
 *
 * Every exported function is total: malformed input returns a sensible value,
 * never a throw. `validateDraft` runs on every keystroke in the composer, and
 * entries arrive from the network, so a crash here is a blank page.
 */
import { MOODS, REACTIONS } from "../types/diary.ts";
import type { DiaryEntry, DiaryEntryDraft, MoodKey, ReactionKey } from "../types/diary.ts";

/**
 * These three must match the check constraints on `diary_entries` in
 * sql/2026-09-16-diary.sql exactly:
 *
 *   body   text not null   check (char_length(body) between 1 and 4000)
 *   title  text            check (title is null or char_length(title) <= 80)
 *   photos text[]          check (coalesce(array_length(photos, 1), 0) <= 4)
 *
 * Drift is invisible until it isn't: a client limit looser than the constraint
 * turns into a Postgres error the user only sees as a Save button that does
 * nothing. `diaryValidation.check.ts` cross-checks these numbers against the SQL
 * file when it's present.
 */
export const MAX_BODY = 4000;
export const MAX_TITLE = 80;
export const MAX_PHOTOS = 4;

/** `ok: false` carries the message shown in `diary-error`. */
export type ValidationResult = { ok: true } | { ok: false; message: string };

const OK: ValidationResult = { ok: true };
const fail = (message: string): ValidationResult => ({ ok: false, message });

const MOOD_KEYS: ReadonlySet<string> = new Set(MOODS.map((mood) => mood.key));
const REACTION_KEYS: ReadonlySet<string> = new Set(REACTIONS.map((reaction) => reaction.key));

const isMoodKey = (value: unknown): value is MoodKey =>
  typeof value === "string" && MOOD_KEYS.has(value);

const isReactionKey = (value: unknown): value is ReactionKey =>
  typeof value === "string" && REACTION_KEYS.has(value);

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * True only for a real calendar day in YYYY-MM-DD form. The round-trip through
 * `Date` is what rejects 2026-02-30: the regex alone would let it through, and
 * Postgres would then reject the insert.
 */
const isCalendarDay = (value: unknown): boolean => {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

/** Today as YYYY-MM-DD in the *device's* timezone, matching the day the user
 *  believes it is rather than UTC's. */
const localToday = (now: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Milliseconds, or null when the timestamp is missing or unparseable. */
const timestamp = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Whether a draft may be saved, and what to tell the user if not.
 *
 * Checks run in reading order — body, title, photos, mood, date — so the
 * message always names the first thing worth fixing.
 *
 * Lengths are measured after trimming, which `diary.ts` must match by writing
 * the trimmed values: the body constraint trims too (`char_length(btrim(body))
 * between 1 and 4000`), but the title constraint does not
 * (`char_length(title) <= 80`), so an untrimmed 80-character title with a
 * trailing space passes here and is refused by Postgres.
 *
 * `today` is injectable so the check file can pin a date; the default is the
 * device's local day.
 */
export const validateDraft = (
  draft: DiaryEntryDraft,
  today: string = localToday(),
): ValidationResult => {
  if (!draft || typeof draft !== "object") return fail("Write something first.");

  const body = text(draft.body).trim();
  if (body.length === 0) return fail("Write something first.");
  if (body.length > MAX_BODY) {
    return fail(`That's a bit long — keep it under ${MAX_BODY} characters.`);
  }

  const title = text(draft.title).trim();
  if (title.length > MAX_TITLE) {
    return fail(`That title's a mouthful — keep it under ${MAX_TITLE} characters.`);
  }

  const photos = Array.isArray(draft.photos) ? draft.photos : [];
  if (photos.length > MAX_PHOTOS) {
    return fail(`Up to ${MAX_PHOTOS} photos per entry — pick your favourites.`);
  }

  const mood = draft.mood;
  if (mood !== null && mood !== undefined && !isMoodKey(mood)) {
    return fail("Pick one of the moods, or leave it blank.");
  }

  if (!isCalendarDay(draft.entryDate)) {
    return fail("That date doesn't look right — pick a day from the calendar.");
  }
  // Both sides are YYYY-MM-DD, so a string compare is a date compare.
  if (isCalendarDay(today) && draft.entryDate > today) {
    return fail("That day hasn't happened yet — pick today or earlier.");
  }

  return OK;
};

/**
 * Where an entry's photo lives in the existing public `stamp-photos` bucket.
 * Keyed by author and entry so a delete can clear the whole folder, and by
 * index so re-uploading the same slot overwrites rather than accumulates.
 */
export const diaryPhotoPath = (userId: string, entryId: string, index: number): string =>
  `${userId}/diary/${entryId}/${index}.jpg`;

/**
 * Whether to show the rose dot on the nav item: any entry by *someone else*
 * written since `seenAt`.
 *
 * Own entries never count — otherwise the dot would be lit permanently for
 * whoever writes most. A null `seenAt` means the diary has never been opened,
 * so any partner entry at all is unread. "Newer" is strict, so re-opening the
 * page (which stamps `seenAt` to now) reliably clears the dot.
 */
export const hasUnread = (
  entries: DiaryEntry[],
  seenAt: string | null | undefined,
  currentUserId: string,
): boolean => {
  if (!Array.isArray(entries) || entries.length === 0) return false;
  const seen = timestamp(seenAt);

  return entries.some((entry) => {
    if (!entry || entry.userId === currentUserId) return false;
    if (seen === null) return true;
    const created = timestamp(entry.createdAt);
    // An unparseable timestamp must not invent an unread badge that can never
    // be cleared.
    return created !== null && created > seen;
  });
};

/**
 * Newest first by `entryDate`, ties broken by `createdAt`. Non-mutating: the
 * feed renders straight from react-query's cache, and sorting that array in
 * place would reorder cached data under other consumers.
 */
export const sortEntries = (entries: DiaryEntry[]): DiaryEntry[] => {
  if (!Array.isArray(entries)) return [];

  return [...entries].sort((a, b) => {
    const dayA = text(a?.entryDate);
    const dayB = text(b?.entryDate);
    if (dayA !== dayB) return dayA < dayB ? 1 : -1;

    const createdA = timestamp(a?.createdAt) ?? 0;
    const createdB = timestamp(b?.createdAt) ?? 0;
    return createdB - createdA;
  });
};

/** The current user's reaction to an entry, or null. Drives `aria-pressed` on
 *  the `diary-react-<key>` buttons. Unknown stored emoji read as no reaction,
 *  so a key retired later can't light up a button that no longer exists. */
export const ownReaction = (entry: DiaryEntry, userId: string): ReactionKey | null => {
  const reactions = Array.isArray(entry?.reactions) ? entry.reactions : [];
  const mine = reactions.find((reaction) => reaction?.userId === userId);
  return mine && isReactionKey(mine.emoji) ? mine.emoji : null;
};

/** How many people picked each reaction. Every key is present, zeroed, so the
 *  bar can render all five buttons without hunting for missing entries. */
export const reactionCounts = (entry: DiaryEntry): Record<ReactionKey, number> => {
  const counts = {} as Record<ReactionKey, number>;
  for (const reaction of REACTIONS) counts[reaction.key] = 0;

  const reactions = Array.isArray(entry?.reactions) ? entry.reactions : [];
  for (const reaction of reactions) {
    if (isReactionKey(reaction?.emoji)) counts[reaction.emoji] += 1;
  }
  return counts;
};
