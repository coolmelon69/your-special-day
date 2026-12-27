/**
 * Self-check for the diary's pure rules. No test framework:
 *   node src/utils/diaryValidation.check.ts
 *
 * Imports the real functions from `diaryValidation.ts` — not copies. The whole
 * reason that module is client-free (no React, no Supabase) is so this file can
 * exercise the shipped logic under plain `node`, the same split, for the same
 * reason, as `coupleScope.ts` / `coupleScope.check.ts`. A check that
 * re-implements its subject verifies nothing.
 *
 * What matters most here is that the client limits match the check constraints
 * in sql/2026-09-16-diary.sql. Drift doesn't look like a bug report — the user
 * taps Save, Postgres rejects the row, and the button appears dead.
 */
// Explicit .ts extensions so this runs under plain `node` — the same convention
// coupleScope.check.ts uses.
import { existsSync, readFileSync } from "node:fs";
import {
  MAX_BODY,
  MAX_PHOTOS,
  MAX_TITLE,
  diaryPhotoPath,
  hasUnread,
  ownReaction,
  reactionCounts,
  sortEntries,
  validateDraft,
} from "./diaryValidation.ts";
import { MOODS, REACTIONS } from "../types/diary.ts";
import type { DiaryEntry, DiaryEntryDraft, MoodKey, ReactionKey } from "../types/diary.ts";

let failures = 0;

const assert = (label: string, condition: boolean) => {
  if (!condition) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};

// --- builders ---------------------------------------------------------------

const draft = (over: Partial<DiaryEntryDraft> = {}): DiaryEntryDraft => ({
  title: null,
  body: "We walked the long way home.",
  mood: null,
  entryDate: "2026-09-16",
  photos: [],
  ...over,
});

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: "entry-1",
  userId: "me",
  coupleId: "couple-9",
  entryDate: "2026-09-16",
  title: null,
  body: "b",
  mood: null,
  photos: [],
  design: null,
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-16T10:00:00.000Z",
  reactions: [],
  ...over,
});

const reaction = (userId: string, emoji: ReactionKey, entryId = "entry-1") => ({
  entryId,
  userId,
  emoji,
  createdAt: "2026-09-16T11:00:00.000Z",
});

const rejects = (d: DiaryEntryDraft, today?: string) => validateDraft(d, today).ok === false;
const accepts = (d: DiaryEntryDraft, today?: string) => validateDraft(d, today).ok === true;
// Read through a widened shape rather than narrowing on `ok`: this repo builds
// with `strictNullChecks: false`, which is why discriminated-union narrowing
// doesn't apply here (AdminSettings.tsx hits the same wall on `GrantResult`).
const messageFor = (d: DiaryEntryDraft, today?: string) => {
  const result = validateDraft(d, today) as { ok: boolean; message?: string };
  return result.message ?? "";
};

/** Local YYYY-MM-DD, so "today" here means the same day the composer sees. */
const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// --- the mood/reaction contract shared with the tests and the UI ------------
// Keys and order are fixed by docs/superpowers/specs/2026-09-16-diary-testids.md
// (testids are `diary-mood-<key>` / `diary-react-<key>`), so a reorder here
// silently breaks the Playwright suite rather than failing a type check.
{
  assert(
    "MOODS keys in the spec's order",
    MOODS.map((m) => m.key).join(",") === "happy,loved,excited,calm,sad,tired",
  );
  assert(
    "REACTIONS keys in the spec's order",
    REACTIONS.map((r) => r.key).join(",") === "heart,laugh,wow,teary,fire",
  );
  assert(
    "every mood carries an emoji and a label",
    MOODS.every((m) => m.emoji.length > 0 && m.label.length > 0),
  );
  assert("every reaction carries an emoji", REACTIONS.every((r) => r.emoji.length > 0));
  assert(
    "mood emoji are distinct",
    new Set(MOODS.map((m) => m.emoji)).size === MOODS.length,
  );
  assert(
    "reaction emoji are distinct",
    new Set(REACTIONS.map((r) => r.emoji)).size === REACTIONS.length,
  );
}

// --- the limits themselves --------------------------------------------------
// The boundary assertions below are written against these constants, so they
// would happily follow a changed limit anywhere it went. These four pin the
// numbers to the ones in docs/superpowers/specs/2026-09-16-diary-design.md —
// 1..4000 body, 80-char title, 4 photos — which is what the SQL check
// constraints are written from.
{
  assert("MAX_BODY is the documented 4000", MAX_BODY === 4000);
  assert("MAX_TITLE is the documented 80", MAX_TITLE === 80);
  assert("MAX_PHOTOS is the documented 4", MAX_PHOTOS === 4);
}

// --- body -------------------------------------------------------------------
// body is the one required field: an entry with photos but no words is still
// rejected, because `body text not null` has no default.
{
  assert("empty body rejected", rejects(draft({ body: "" })));
  assert("whitespace-only body rejected", rejects(draft({ body: "   \n\t  " })));
  assert("missing body rejected", rejects(draft({ body: undefined as unknown as string })));
  assert("null body rejected", rejects(draft({ body: null as unknown as string })));
  assert(
    "empty body message asks for words",
    messageFor(draft({ body: "" })) === "Write something first.",
  );
  assert("one character is enough", accepts(draft({ body: "x" })));
  assert("body at exactly MAX_BODY accepted", accepts(draft({ body: "x".repeat(MAX_BODY) })));
  assert("body at MAX_BODY + 1 rejected", rejects(draft({ body: "x".repeat(MAX_BODY + 1) })));
  assert(
    "over-long body message names the limit",
    messageFor(draft({ body: "x".repeat(MAX_BODY + 1) })).includes(String(MAX_BODY)),
  );
  assert(
    "trailing whitespace does not push a full body over",
    accepts(draft({ body: `${"x".repeat(MAX_BODY)}   \n` })),
  );
}

// --- title ------------------------------------------------------------------
{
  assert("null title accepted", accepts(draft({ title: null })));
  assert("undefined title accepted", accepts(draft({ title: undefined })));
  assert("blank title accepted", accepts(draft({ title: "   " })));
  assert("title at exactly MAX_TITLE accepted", accepts(draft({ title: "t".repeat(MAX_TITLE) })));
  assert("title at MAX_TITLE + 1 rejected", rejects(draft({ title: "t".repeat(MAX_TITLE + 1) })));
  assert(
    "over-long title message names the limit",
    messageFor(draft({ title: "t".repeat(MAX_TITLE + 1) })).includes(String(MAX_TITLE)),
  );
}

// --- photos -----------------------------------------------------------------
{
  const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://x/${i}.jpg`);
  assert("no photos accepted", accepts(draft({ photos: [] })));
  assert("MAX_PHOTOS photos accepted", accepts(draft({ photos: urls(MAX_PHOTOS) })));
  assert("MAX_PHOTOS + 1 photos rejected", rejects(draft({ photos: urls(MAX_PHOTOS + 1) })));
  assert(
    "too-many-photos message names the limit",
    messageFor(draft({ photos: urls(MAX_PHOTOS + 1) })).includes(String(MAX_PHOTOS)),
  );
  assert(
    "missing photos array treated as none",
    accepts(draft({ photos: undefined as unknown as string[] })),
  );
  assert(
    "non-array photos does not throw",
    accepts(draft({ photos: "nope" as unknown as string[] })),
  );
}

// --- mood -------------------------------------------------------------------
// The mood column is constrained to these keys in SQL, so an unknown key is a
// failed insert, not a blank chip.
{
  assert("null mood accepted", accepts(draft({ mood: null })));
  assert("undefined mood accepted", accepts(draft({ mood: undefined })));
  assert(
    "every known mood key accepted",
    MOODS.every((m) => accepts(draft({ mood: m.key }))),
  );
  assert("unknown mood rejected", rejects(draft({ mood: "grumpy" as MoodKey })));
  assert("empty-string mood rejected", rejects(draft({ mood: "" as MoodKey })));
  assert(
    "mood is matched by key, not label",
    rejects(draft({ mood: "Happy" as MoodKey })),
  );
}

// --- entryDate --------------------------------------------------------------
{
  assert("today accepted", accepts(draft({ entryDate: isoDay(0) })));
  assert("yesterday accepted", accepts(draft({ entryDate: isoDay(-1) })));
  assert("tomorrow rejected", rejects(draft({ entryDate: isoDay(1) })));
  assert(
    "future date rejected against an injected today",
    rejects(draft({ entryDate: "2026-09-17" }), "2026-09-16"),
  );
  assert(
    "same day accepted against an injected today",
    accepts(draft({ entryDate: "2026-09-16" }), "2026-09-16"),
  );
  assert("unpadded date rejected", rejects(draft({ entryDate: "2026-9-16" })));
  assert("slashed date rejected", rejects(draft({ entryDate: "16/09/2026" })));
  assert("nonsense date rejected", rejects(draft({ entryDate: "not-a-date" })));
  assert("empty date rejected", rejects(draft({ entryDate: "" })));
  assert("missing date rejected", rejects(draft({ entryDate: undefined as unknown as string })));
  assert(
    "impossible calendar date rejected",
    rejects(draft({ entryDate: "2026-02-30" }), "2026-09-16"),
  );
  assert("month 13 rejected", rejects(draft({ entryDate: "2026-13-01" }), "2026-09-16"));
  assert(
    "leap day accepted in a leap year",
    accepts(draft({ entryDate: "2024-02-29" }), "2026-09-16"),
  );
}

// --- validateDraft is total -------------------------------------------------
// Malformed input returns a message; it never throws, because the composer
// calls this on every keystroke.
{
  let threw = false;
  let result: ReturnType<typeof validateDraft> | null = null;
  try {
    result = validateDraft(null as unknown as DiaryEntryDraft);
  } catch {
    threw = true;
  }
  assert("validateDraft(null) does not throw", !threw);
  assert("validateDraft(null) rejects", result !== null && result.ok === false);

  let threwUndefined = false;
  try {
    validateDraft(undefined as unknown as DiaryEntryDraft);
  } catch {
    threwUndefined = true;
  }
  assert("validateDraft(undefined) does not throw", !threwUndefined);
}

// --- diaryPhotoPath ---------------------------------------------------------
// Must match the storage layout in the design doc:
//   <user_id>/diary/<entry_id>/<index>.jpg  in the existing stamp-photos bucket.
{
  assert(
    "photo path shape",
    diaryPhotoPath("user-1", "entry-7", 0) === "user-1/diary/entry-7/0.jpg",
  );
  assert(
    "photo path uses the index",
    diaryPhotoPath("user-1", "entry-7", 3) === "user-1/diary/entry-7/3.jpg",
  );
}

// --- hasUnread --------------------------------------------------------------
// Drives the rose dot on the nav item. Own entries must never light it, or the
// dot is on permanently for whoever writes most.
{
  const mine = entry({ id: "a", userId: "me", createdAt: "2026-09-16T12:00:00.000Z" });
  const hersNew = entry({ id: "b", userId: "her", createdAt: "2026-09-16T12:00:00.000Z" });
  const hersOld = entry({ id: "c", userId: "her", createdAt: "2026-09-10T09:00:00.000Z" });
  const seenAt = "2026-09-15T00:00:00.000Z";

  assert("no entries is never unread", hasUnread([], seenAt, "me") === false);
  assert("no entries and no seenAt is never unread", hasUnread([], null, "me") === false);
  assert("only own entries is never unread", hasUnread([mine], seenAt, "me") === false);
  assert(
    "own entry newer than seenAt still not unread",
    hasUnread([mine], "2026-09-01T00:00:00.000Z", "me") === false,
  );
  assert("partner entry newer than seenAt is unread", hasUnread([hersNew], seenAt, "me") === true);
  assert("partner entry older than seenAt is read", hasUnread([hersOld], seenAt, "me") === false);
  assert("null seenAt with a partner entry is unread", hasUnread([hersOld], null, "me") === true);
  assert(
    "undefined seenAt with a partner entry is unread",
    hasUnread([hersOld], undefined, "me") === true,
  );
  assert("null seenAt with only own entries is read", hasUnread([mine], null, "me") === false);
  assert(
    "createdAt exactly at seenAt is read",
    hasUnread([entry({ userId: "her", createdAt: seenAt })], seenAt, "me") === false,
  );
  assert(
    "one new partner entry among own ones is unread",
    hasUnread([mine, hersOld, hersNew], seenAt, "me") === true,
  );
  assert(
    "the partner sees her own entries as read",
    hasUnread([hersNew], seenAt, "her") === false,
  );
  assert(
    "a non-array entry list does not throw",
    hasUnread(null as unknown as DiaryEntry[], seenAt, "me") === false,
  );
  assert(
    "an unparseable createdAt never invents an unread",
    hasUnread([entry({ userId: "her", createdAt: "soon" })], seenAt, "me") === false,
  );
}

// --- sortEntries ------------------------------------------------------------
{
  const older = entry({ id: "older", entryDate: "2026-09-10", createdAt: "2026-09-10T08:00:00Z" });
  const newer = entry({ id: "newer", entryDate: "2026-09-16", createdAt: "2026-09-16T08:00:00Z" });
  const sameDayEarly = entry({
    id: "same-early",
    entryDate: "2026-09-16",
    createdAt: "2026-09-16T07:00:00Z",
  });
  const sameDayLate = entry({
    id: "same-late",
    entryDate: "2026-09-16",
    createdAt: "2026-09-16T21:00:00Z",
  });

  const input = [older, sameDayEarly, sameDayLate];
  const inputOrder = input.map((e) => e.id).join(",");
  const sorted = sortEntries(input);

  assert("newest entryDate first", sorted[0].entryDate === "2026-09-16");
  assert(
    "same-day ties broken by createdAt, newest first",
    sorted.map((e) => e.id).join(",") === "same-late,same-early,older",
  );
  assert("the input array is not mutated", input.map((e) => e.id).join(",") === inputOrder);
  assert("a new array is returned", sorted !== input);
  assert("nothing is dropped", sorted.length === input.length);
  assert(
    "already-sorted input stays put",
    sortEntries([newer, older]).map((e) => e.id).join(",") === "newer,older",
  );
  assert("empty list sorts to empty", sortEntries([]).length === 0);
  assert(
    "a non-array does not throw",
    sortEntries(null as unknown as DiaryEntry[]).length === 0,
  );
}

// --- ownReaction ------------------------------------------------------------
// Feeds aria-pressed on `diary-react-<key>`, so "nobody reacted" and "I reacted"
// have to be distinguishable without a throw.
{
  const withMine = entry({
    reactions: [reaction("her", "laugh"), reaction("me", "heart")],
  });
  assert("own reaction found", ownReaction(withMine, "me") === "heart");
  assert("partner's reaction is not mine", ownReaction(withMine, "her") === "laugh");
  assert("no reaction returns null", ownReaction(entry(), "me") === null);
  assert(
    "a stranger has no reaction here",
    ownReaction(withMine, "someone-else") === null,
  );
  assert(
    "a missing reactions array does not throw",
    ownReaction(entry({ reactions: undefined as unknown as [] }), "me") === null,
  );
  assert("a null entry does not throw", ownReaction(null as unknown as DiaryEntry, "me") === null);
  assert("an unknown stored emoji is ignored", ownReaction(
    entry({ reactions: [reaction("me", "thumbs" as ReactionKey)] }),
    "me",
  ) === null);
}

// --- reactionCounts ---------------------------------------------------------
{
  const counted = reactionCounts(
    entry({
      reactions: [
        reaction("me", "heart"),
        reaction("her", "heart"),
        reaction("them", "fire"),
        reaction("odd", "thumbs" as ReactionKey),
      ],
    }),
  );
  assert("counts repeated reactions", counted.heart === 2);
  assert("counts a single reaction", counted.fire === 1);
  assert("unused reactions are zero, not missing", counted.wow === 0);
  assert("unknown emoji are not counted", Object.values(counted).reduce((a, b) => a + b, 0) === 3);
  assert(
    "every reaction key is present",
    REACTIONS.every((r) => typeof counted[r.key] === "number"),
  );

  const empty = reactionCounts(entry());
  assert(
    "an entry with no reactions counts all zeroes",
    REACTIONS.every((r) => empty[r.key] === 0),
  );
  assert(
    "a missing reactions array does not throw",
    reactionCounts(entry({ reactions: undefined as unknown as [] })).heart === 0,
  );
  assert(
    "a null entry does not throw",
    reactionCounts(null as unknown as DiaryEntry).heart === 0,
  );
}

// --- the limits must match the SQL check constraints ------------------------
// sql/2026-09-16-diary.sql is written alongside this. If it isn't there yet
// this block is skipped rather than failed — but once it exists, a limit that
// drifts from the constraint is caught here instead of by a dead Save button.
{
  const sqlPath = new URL("../../sql/2026-09-16-diary.sql", import.meta.url);
  if (existsSync(sqlPath)) {
    const sql = readFileSync(sqlPath, "utf8");
    assert("SQL states the body limit this file uses", sql.includes(String(MAX_BODY)));
    assert("SQL states the title limit this file uses", sql.includes(String(MAX_TITLE)));
    if (sql.includes("mood")) {
      assert(
        "SQL constrains mood to the same keys",
        MOODS.every((m) => sql.includes(`'${m.key}'`)),
      );
    }
    if (sql.includes("emoji")) {
      // The reaction column stores keys, not glyphs — so an emoji swap in the UI
      // stays a rendering change and never touches the database.
      assert(
        "SQL constrains reactions to the same keys",
        REACTIONS.every((r) => sql.includes(`'${r.key}'`)),
      );
    }
  } else {
    console.log("(sql/2026-09-16-diary.sql not present yet — limit cross-check skipped)");
  }
}

if (failures) {
  console.error(`diaryValidation.check.ts: ${failures} assertion(s) failed`);
  process.exit(1);
}
console.log("diaryValidation.check.ts: all assertions passed");
process.exit(0);
