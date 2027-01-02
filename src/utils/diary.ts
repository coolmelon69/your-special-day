/**
 * The diary's Supabase layer: reads, writes, photo upload, seen-at.
 *
 * Shaped exactly like `supabaseSync.ts` — `isSupabaseAvailable()` guard first,
 * `currentScope()` resolved once per call into a local, `applyScope` /
 * `scopeColumns` from `./coupleScope` on every query, and `console.error` on
 * failure. Failed writes return a safe value (`null`, `false`). Failed reads
 * throw: an empty list would be kept and shown as an empty diary, while a throw
 * gets retried and then shown as an error.
 *
 * The rules themselves are NOT here: `./diaryValidation` owns them so its check
 * file can run under plain `node`. This module calls those functions, it does
 * not restate them.
 *
 * Tables, constraints and policies: sql/2026-09-16-diary.sql.
 * Design: docs/superpowers/specs/2026-09-16-diary-design.md.
 */
import { supabase, isSupabaseAvailable } from "./supabaseClient";
import { getCurrentUser } from "./auth";
import { currentScope } from "./supabaseSync";
import { applyScope, scopeColumns, type Scope } from "./coupleScope";
import { compressImage, dataURLtoBlob } from "./photoProcessing";
import { MAX_PHOTOS, diaryPhotoPath, sortEntries, validateDraft } from "./diaryValidation";
import { getSignedPhotoUrls } from "./signedPhoto";
import { designToSave } from "./postcardDesigns";
import type {
  DiaryEntry,
  DiaryEntryDraft,
  DiaryEntryRow,
  DiaryReaction,
  DiaryReactionRow,
  MoodKey,
  ReactionKey,
} from "@/types/diary";

/** The existing public bucket. No new bucket, so no Supabase dashboard step —
 *  its per-user prefix policies already cover `<user_id>/diary/...`. */
const STORAGE_BUCKET = "stamp-photos";

/** A couple's journal, not a warehouse. High enough to never bite, low enough
 *  that a runaway table can't hang the feed. Matches supabaseSync's habit of
 *  bounding every list read. */
const FEED_LIMIT = 500;

// ---------------------------------------------------------------------------
// Row -> domain
// ---------------------------------------------------------------------------

/**
 * `mood` and `emoji` arrive as plain `text`. They are cast rather than
 * re-validated because the check constraints in sql/2026-09-16-diary.sql are
 * what guarantee the values, and the pure helpers that read them
 * (`ownReaction`, `reactionCounts`) already ignore keys they don't recognise —
 * so a key retired later degrades to "no reaction", not to a crash.
 */
export const rowToEntry = (row: DiaryEntryRow, reactions: DiaryReaction[] = []): DiaryEntry => ({
  id: row.id,
  userId: row.user_id,
  coupleId: row.couple_id ?? null,
  entryDate: row.entry_date,
  title: row.title ?? null,
  body: row.body,
  mood: (row.mood ?? null) as MoodKey | null,
  // `photos` is `not null default '{}'` in SQL, but a row read through an older
  // client or a partial migration can still surface null.
  photos: Array.isArray(row.photos) ? row.photos : [],
  design: row.design ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  reactions,
});

export const rowToReaction = (row: DiaryReactionRow): DiaryReaction => ({
  entryId: row.entry_id,
  userId: row.user_id,
  emoji: row.emoji as ReactionKey,
  createdAt: row.created_at,
});

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

/** `<user_id>/diary/<entry_id>/<index>.jpg` — the index is the slot. */
const PHOTO_SLOT = /\/(\d+)\.jpg$/;

/**
 * Which of the four slots the surviving photos already occupy.
 *
 * Needed because `diaryPhotoPath` keys on the index: after an edit that removes
 * the middle photo, appending at `kept.length` would land on a slot that is
 * still in use and silently overwrite a photo the user kept. Free slots are
 * found instead.
 */
const freeSlots = (kept: string[]): number[] => {
  const used = new Set<number>();
  for (const url of kept) {
    const match = typeof url === "string" ? PHOTO_SLOT.exec(url) : null;
    if (match) used.add(Number(match[1]));
  }

  const free: number[] = [];
  for (let slot = 0; slot < MAX_PHOTOS; slot++) {
    if (!used.has(slot)) free.push(slot);
  }
  return free;
};

/** The object path inside `stamp-photos`, or null for a URL that isn't ours. */
const storagePath = (url: string): string | null => {
  if (typeof url !== "string") return null;
  const parts = url.split(`/${STORAGE_BUCKET}/`);
  return parts.length === 2 ? parts[1] : null;
};

/** Compress, upload, return the public URL. Null on any failure — the caller
 *  keeps the entry and the photos that did work. */
const uploadPhoto = async (
  userId: string,
  entryId: string,
  slot: number,
  file: File,
): Promise<string | null> => {
  if (!supabase) return null;

  try {
    const blob = dataURLtoBlob(await compressImage(file));
    const path = diaryPhotoPath(userId, entryId, slot);

    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, {
      contentType: "image/jpeg",
      // Same slot, same object: re-uploading replaces rather than accumulates.
      upsert: true,
    });
    if (error) {
      console.error("Error uploading diary photo:", error);
      return null;
    }

    // Private bucket: store the object path, signed at render time.
    return path;
  } catch (err) {
    console.error("Error in uploadPhoto:", err);
    return null;
  }
};

/**
 * Upload what fits alongside `kept`, sequentially, and return only the URLs
 * that landed. A failed file is skipped, not fatal: losing an image is a
 * nuisance, losing the writing is not recoverable.
 */
const uploadPhotos = async (
  userId: string,
  entryId: string,
  files: File[],
  kept: string[] = [],
): Promise<string[]> => {
  const queue = Array.isArray(files) ? files.filter(Boolean) : [];
  if (queue.length === 0) return [];

  const slots = freeSlots(kept);
  // Two caps, and both matter: `slots` is what the path scheme allows, and
  // `MAX_PHOTOS - kept.length` is what the check constraint allows when a kept
  // URL isn't one of ours and so occupies no parseable slot.
  const room = Math.min(slots.length, Math.max(0, MAX_PHOTOS - kept.length));

  const uploaded: string[] = [];
  for (let i = 0; i < Math.min(room, queue.length); i++) {
    const url = await uploadPhoto(userId, entryId, slots[i], queue[i]);
    if (url) uploaded.push(url);
  }
  return uploaded;
};

/** Best effort: the row is the source of truth, a leaked object is litter. */
const removePhotos = async (urls: string[]): Promise<void> => {
  if (!supabase || !Array.isArray(urls) || urls.length === 0) return;

  const paths = urls.map(storagePath).filter((path): path is string => !!path);
  if (paths.length === 0) return;

  try {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    if (error) console.error("Error deleting diary photos:", error);
  } catch (err) {
    console.error("Error in removePhotos:", err);
  }
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * Every reaction on the given entries, in ONE query.
 *
 * `diary_reactions` carries no scope columns — it inherits visibility from its
 * parent entry through the EXISTS in its RLS policies — so this is keyed by the
 * entry ids we were already allowed to read rather than by `applyScope`.
 */
const loadReactions = async (entryIds: string[]): Promise<Map<string, DiaryReaction[]>> => {
  const byEntry = new Map<string, DiaryReaction[]>();
  if (!supabase || entryIds.length === 0) return byEntry;

  try {
    const { data, error } = await supabase
      .from("diary_reactions")
      .select("*")
      .in("entry_id", entryIds);

    if (error) {
      // An entry with no reactions renders fine; a diary with no entries does
      // not. A reaction read that fails must not take the feed down with it.
      console.error("Error loading diary reactions:", error);
      return byEntry;
    }

    for (const row of (data ?? []) as DiaryReactionRow[]) {
      const reaction = rowToReaction(row);
      const existing = byEntry.get(row.entry_id);
      if (existing) existing.push(reaction);
      else byEntry.set(row.entry_id, [reaction]);
    }
  } catch (err) {
    console.error("Error in loadReactions:", err);
  }

  return byEntry;
};

/**
 * The feed: every entry in scope, newest first, each with its reactions.
 *
 * The ORDER BY matches `diary_entries_recent_idx` (entry_date desc, created_at
 * desc); `sortEntries` then re-applies the same order client-side, which is what
 * the UI and the check file are written against and what keeps the feed stable
 * if a row arrives out of order.
 *
 * `userId` is the account the answer will be kept under. Throws when the read
 * fails or that account is no longer the one signed in, so `[]` always means
 * their diary really is empty.
 */
export const listEntries = async (userId: string): Promise<DiaryEntry[]> => {
  if (!isSupabaseAvailable() || !supabase) {
    throw new Error("The diary isn't connected");
  }

  const scope = await currentScope();
  if (scope?.userId !== userId) {
    throw new Error("Your account couldn't be checked");
  }

  try {
    const { data, error } = await applyScope(
      supabase.from("diary_entries").select("*"),
      scope,
    )
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(FEED_LIMIT);

    if (error) {
      throw new Error(error.message);
    }

    const rows = (data ?? []) as DiaryEntryRow[];
    if (rows.length === 0) return [];

    const reactions = await loadReactions(rows.map((row) => row.id));
    const entries = sortEntries(rows.map((row) => rowToEntry(row, reactions.get(row.id) ?? [])));
    // Private bucket: sign each stored photo path (or old public URL) for viewing.
    const flat = entries.flatMap((e) => e.photos);
    const signed = await getSignedPhotoUrls(supabase, flat);
    let k = 0;
    for (const e of entries) e.photos = e.photos.map(() => signed[k++] ?? flat[k - 1]).filter((u): u is string => !!u);
    return entries;
  } catch (err) {
    console.error("Error loading diary entries:", err);
    throw err;
  }
};

/** Reactions for one entry, as the domain shape. Used after a write so the
 *  returned entry carries its real reactions rather than an empty list. */
const reactionsFor = async (entryId: string): Promise<DiaryReaction[]> =>
  (await loadReactions([entryId])).get(entryId) ?? [];

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * The columns an entry write sends, trimmed.
 *
 * Trimming is not cosmetic. `validateDraft` measures lengths *after* trimming,
 * and the SQL body constraint trims too — but the title constraint does not
 * (`char_length(title) <= 80`). An 80-character title with a trailing space
 * therefore passes client validation and is refused by Postgres, which the user
 * only sees as a Save button that does nothing. Trim once, here, on the way out.
 */
export const entryFields = (draft: DiaryEntryDraft) => {
  const title = typeof draft.title === "string" ? draft.title.trim() : "";
  return {
    // Left out unless the draft says something about it, so a rewrite that
    // didn't touch the card can't change it.
    ...(draft.design !== undefined ? { design: designToSave(draft.design) } : {}),
    entry_date: draft.entryDate,
    // A blank title is no title — otherwise an empty string renders as an
    // empty heading on the card.
    title: title.length > 0 ? title : null,
    body: typeof draft.body === "string" ? draft.body.trim() : "",
    mood: draft.mood ?? null,
  };
};

/**
 * Upload a page's photos once the page itself is saved, and put them on it. If
 * an upload fails the page and every photo that did land are kept.
 */
export const attachNewPhotos = async (saved: DiaryEntryRow, files: File[]): Promise<DiaryEntry> => {
  if (!supabase) return rowToEntry(saved, []);

  const photos = await uploadPhotos(saved.user_id, saved.id, files);
  if (photos.length === 0) return rowToEntry(saved, []);

  const { data, error } = await supabase
    .from("diary_entries")
    .update({ photos })
    .eq("id", saved.id)
    .select()
    .single();

  // The entry stands; only the photo URLs failed to attach.
  if (error || !data) console.error("Error attaching diary photos:", error);
  return rowToEntry((data ?? saved) as DiaryEntryRow, []);
};

/**
 * Write a new entry, then its photos.
 *
 * Two steps on purpose: the photo path is keyed by the entry id, which only
 * exists after the insert. If an upload fails the entry and every photo that
 * did land are kept — the writing is the part that can't be redone.
 *
 * Returns null on invalid input. The composer validates too; this is the trust
 * boundary, and it is what stops a stale tab writing a row the app can't render.
 */
export const createEntry = async (
  draft: DiaryEntryDraft,
  files: File[] = [],
): Promise<DiaryEntry | null> => {
  if (!isSupabaseAvailable() || !supabase) {
    return null;
  }

  const scope = await currentScope();
  if (!scope) {
    console.warn("User must be authenticated to write a diary entry");
    return null;
  }

  const validation = validateDraft(draft);
  if (!validation.ok) {
    console.warn("Refusing to save an invalid diary entry");
    return null;
  }

  try {
    const { data, error } = await supabase
      .from("diary_entries")
      .insert({ ...scopeColumns(scope), ...entryFields(draft), photos: [] })
      .select()
      .single();

    if (error || !data) {
      console.error("Error creating diary entry:", error);
      return null;
    }

    return await attachNewPhotos(data as DiaryEntryRow, files);
  } catch (err) {
    console.error("Error in createEntry:", err);
    return null;
  }
};

/**
 * Edit an entry. Author only — the UPDATE policy carries `user_id = auth.uid()`
 * on top of the scope predicate, so a partner's edit matches zero rows and
 * `.single()` turns that into an error. That failure is surfaced as null rather
 * than swallowed: an edit that silently did nothing is worse than one that says
 * it failed.
 *
 * `draft.photos` is the surviving photo URLs (the composer works in URLs, never
 * Files); `removedPhotoUrls` are the ones to clear from storage.
 */
export const updateEntry = async (
  id: string,
  draft: DiaryEntryDraft,
  newFiles: File[] = [],
  removedPhotoUrls: string[] = [],
): Promise<DiaryEntry | null> => {
  if (!isSupabaseAvailable() || !supabase) {
    return null;
  }

  const scope = await currentScope();
  if (!scope) {
    console.warn("User must be authenticated to edit a diary entry");
    return null;
  }

  const validation = validateDraft(draft);
  if (!validation.ok) {
    console.warn("Refusing to save an invalid diary entry");
    return null;
  }

  const kept = Array.isArray(draft.photos) ? draft.photos : [];

  try {
    // The text first, on its own. If RLS refuses this, nothing has been
    // uploaded and nothing has been deleted from storage yet.
    const { data, error } = await applyScope(
      supabase.from("diary_entries").update({ ...entryFields(draft), photos: kept }).eq("id", id),
      scope,
    )
      .select()
      .single();

    if (error || !data) {
      console.error("Error updating diary entry:", error);
      return null;
    }

    let row = data as DiaryEntryRow;

    // Removals BEFORE uploads, not after: a removed photo frees its slot, and
    // a new file may be handed that same slot. Deleting afterwards would take
    // the freshly uploaded object with it.
    const removed = Array.isArray(removedPhotoUrls) ? removedPhotoUrls : [];
    await removePhotos(removed.filter((url) => !kept.includes(url)));

    const uploaded = await uploadPhotos(scope.userId, id, newFiles, kept);
    if (uploaded.length > 0) {
      const { data: withPhotos, error: photoError } = await applyScope(
        supabase.from("diary_entries").update({ photos: [...kept, ...uploaded] }).eq("id", id),
        scope,
      )
        .select()
        .single();

      if (photoError || !withPhotos) {
        console.error("Error attaching diary photos:", photoError);
      } else {
        row = withPhotos as DiaryEntryRow;
      }
    }

    return rowToEntry(row, await reactionsFor(id));
  } catch (err) {
    console.error("Error in updateEntry:", err);
    return null;
  }
};

/**
 * Delete an entry. Reactions cascade (`on delete cascade` on the foreign key),
 * so only the row and its storage objects are dealt with here.
 *
 * `.select("id")` on the delete is what distinguishes "deleted" from "RLS
 * matched nothing" — a partner's delete is a no-op that PostgREST reports
 * without an error.
 */
export const deleteEntry = async (id: string): Promise<boolean> => {
  if (!isSupabaseAvailable() || !supabase) {
    return false;
  }

  const scope = await currentScope();
  if (!scope) {
    console.warn("User must be authenticated to delete a diary entry");
    return false;
  }

  try {
    // Read the photo URLs while the row still exists; after the delete there is
    // nothing left to say which objects belonged to it.
    const { data: existing } = await applyScope(
      supabase.from("diary_entries").select("photos").eq("id", id),
      scope,
    ).maybeSingle();

    const photos = Array.isArray((existing as DiaryEntryRow | null)?.photos)
      ? (existing as DiaryEntryRow).photos
      : [];

    const { data, error } = await applyScope(
      supabase.from("diary_entries").delete().eq("id", id),
      scope,
    ).select("id");

    if (error) {
      console.error("Error deleting diary entry:", error);
      return false;
    }
    if (!data || data.length === 0) {
      console.error("Diary entry not deleted — only its author may delete it:", id);
      return false;
    }

    await removePhotos(photos);
    return true;
  } catch (err) {
    console.error("Error in deleteEntry:", err);
    return false;
  }
};

/**
 * One reaction per user per entry, changeable, and tapping the one you already
 * picked clears it. The primary key `(entry_id, user_id)` is the conflict
 * target, so a double-tap cannot fork two rows.
 *
 * Scoped by `user_id` rather than `applyScope`: `diary_reactions` has no scope
 * columns of its own, and `scope.userId` is `auth.uid()`, which is exactly what
 * the policy's `user_id = auth.uid()` half requires.
 */
export const toggleReaction = async (entryId: string, emoji: ReactionKey): Promise<boolean> => {
  if (!isSupabaseAvailable() || !supabase) {
    return false;
  }

  const scope: Scope | null = await currentScope();
  if (!scope) {
    console.warn("User must be authenticated to react to a diary entry");
    return false;
  }

  try {
    const { data: existing, error: readError } = await supabase
      .from("diary_reactions")
      .select("emoji")
      .eq("entry_id", entryId)
      .eq("user_id", scope.userId)
      .maybeSingle();

    if (readError) {
      console.error("Error reading diary reaction:", readError);
      return false;
    }

    const current = (existing as { emoji?: string } | null)?.emoji ?? null;

    if (current === emoji) {
      const { error } = await supabase
        .from("diary_reactions")
        .delete()
        .eq("entry_id", entryId)
        .eq("user_id", scope.userId);

      if (error) {
        console.error("Error clearing diary reaction:", error);
        return false;
      }
      return true;
    }

    const { error } = await supabase
      .from("diary_reactions")
      .upsert(
        { entry_id: entryId, user_id: scope.userId, emoji },
        { onConflict: "entry_id,user_id" },
      );

    if (error) {
      console.error("Error saving diary reaction:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error in toggleReaction:", err);
    return false;
  }
};

// ---------------------------------------------------------------------------
// Seen-at — the read marker behind the nav dot
// ---------------------------------------------------------------------------

/**
 * Stamp "I have read the diary up to now" on the caller's own profile row.
 *
 * `profiles` is personal, one row per user with its own policies, so this goes
 * through `getCurrentUser` rather than `currentScope` — no couple lookup is
 * needed, and that saves the extra profile read `currentScope` would do.
 *
 * An UPDATE, never an upsert: `profiles` has NOT NULL columns with no defaults
 * (display_name, birthday, trainer_name, avatar_id), so inserting a bare row
 * here would fail. A user without a profile row hasn't finished onboarding.
 */
export const markDiarySeen = async (): Promise<void> => {
  if (!isSupabaseAvailable() || !supabase) return;

  const user = await getCurrentUser();
  if (!user) return;

  try {
    const { error } = await supabase
      .from("profiles")
      .update({ diary_seen_at: new Date().toISOString() })
      .eq("user_id", user.id);

    if (error) console.error("Error marking the diary as seen:", error);
  } catch (err) {
    console.error("Error in markDiarySeen:", err);
  }
};

/** The caller's read marker, or null when they have never opened the diary —
 *  which `hasUnread` treats as "every partner entry is unread". That is why a
 *  failed read throws instead. */
export const loadDiarySeenAt = async (userId: string): Promise<string | null> => {
  if (!isSupabaseAvailable() || !supabase) throw new Error("The diary isn't connected");

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("diary_seen_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw new Error(error.message);

    return (data as { diary_seen_at?: string | null } | null)?.diary_seen_at ?? null;
  } catch (err) {
    console.error("Error loading the diary seen marker:", err);
    throw err;
  }
};
