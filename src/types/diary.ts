/**
 * Shared types + constants for the Diary. No logic lives here, and nothing in
 * this file may import React or Supabase: `diaryValidation.ts` depends on it and
 * has to stay runnable under plain `node` for its check file.
 *
 * The mood and reaction keys, and their order, are the contract in
 * docs/superpowers/specs/2026-09-16-diary-testids.md — testids are built as
 * `diary-mood-<key>` and `diary-react-<key>`, the mood keys are the values the
 * `mood` check constraint in sql/2026-09-16-diary.sql accepts, and the UI
 * renders both lists in array order. Reordering or renaming is a three-place
 * change, not a cosmetic one.
 */

/** One selectable mood. `key` is what's stored; `emoji`/`label` are for the UI. */
export interface Mood {
  key: string;
  emoji: string;
  label: string;
}

/** One selectable reaction. `key` is what's stored in `diary_reactions.emoji`. */
export interface Reaction {
  key: string;
  emoji: string;
}

/** Fixed order: happy, loved, excited, calm, sad, tired. */
export const MOODS = [
  { key: "happy", emoji: "😊", label: "Happy" },
  { key: "loved", emoji: "🥰", label: "Loved" },
  { key: "excited", emoji: "🤩", label: "Excited" },
  { key: "calm", emoji: "😌", label: "Calm" },
  { key: "sad", emoji: "😢", label: "Sad" },
  { key: "tired", emoji: "😴", label: "Tired" },
] as const satisfies readonly Mood[];

/** Fixed order: heart, laugh, wow, teary, fire. One per user per entry. */
export const REACTIONS = [
  { key: "heart", emoji: "❤️" },
  { key: "laugh", emoji: "😂" },
  { key: "wow", emoji: "😮" },
  { key: "teary", emoji: "🥹" },
  { key: "fire", emoji: "🔥" },
] as const satisfies readonly Reaction[];

/** Derived from `MOODS`, never hand-written — one source of truth for the keys. */
export type MoodKey = (typeof MOODS)[number]["key"];

/** Derived from `REACTIONS`, never hand-written. */
export type ReactionKey = (typeof REACTIONS)[number]["key"];

/** One partner's reaction to an entry. Primary key is (entryId, userId): one
 *  reaction per person per entry, changeable. */
export interface DiaryReaction {
  entryId: string;
  userId: string;
  emoji: ReactionKey;
  /** ISO timestamp. */
  createdAt: string;
}

/**
 * A diary entry as the UI sees it, with its reactions already attached.
 *
 * `coupleId` is null for solo accounts — the same scope rule as every other
 * shared table (see `src/utils/coupleScope.ts`).
 */
export interface DiaryEntry {
  id: string;
  /** Author. Only the author may edit or delete; the partner reads and reacts. */
  userId: string;
  coupleId: string | null;
  /** The day the entry is *about*, YYYY-MM-DD — not necessarily when it was written. */
  entryDate: string;
  title: string | null;
  body: string;
  mood: MoodKey | null;
  /** Public URLs, at most `MAX_PHOTOS`. */
  photos: string[];
  /** The postcard it was sent in: a preset key or a postcard_designs id. Null
   *  is the plain page, which is every entry from before postcards. */
  design: string | null;
  /** ISO timestamp. */
  createdAt: string;
  /** ISO timestamp. */
  updatedAt: string;
  reactions: DiaryReaction[];
}

/** What the composer hands back. `photos` are already-uploaded public URLs, so
 *  validation never has to know about File objects or the storage bucket. */
export interface DiaryEntryDraft {
  title: string | null;
  body: string;
  mood: MoodKey | null;
  /** YYYY-MM-DD, today or earlier. */
  entryDate: string;
  photos: string[];
  /** The postcard to send it in. Left out when a rewrite didn't change it. */
  design?: string | null;
}

/** `diary_entries` exactly as Postgres returns it. Mapped to `DiaryEntry` by
 *  `rowToEntry` in `src/utils/diary.ts`. */
export interface DiaryEntryRow {
  id: string;
  user_id: string;
  couple_id: string | null;
  entry_date: string;
  title: string | null;
  body: string;
  mood: string | null;
  photos: string[] | null;
  design?: string | null;
  created_at: string;
  updated_at: string;
}

/** `diary_reactions` exactly as Postgres returns it. */
export interface DiaryReactionRow {
  entry_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}
