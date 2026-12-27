/**
 * React-Query wrappers around `src/utils/diary.ts`.
 *
 * Two hooks, deliberately: `useDiary` for the diary page, `useDiaryUnread` for
 * the nav item on every page. They share `diaryKeys.entries`, so the nav's read
 * is deduped against the page's rather than being a second round trip, and both
 * declare the same `staleTime` — a shared key with mismatched stale times
 * refetches whenever the stricter observer mounts.
 *
 * Nothing here throws on a failed write. The util layer already degrades to
 * `null` / `false` and logs; the mutations translate that into the boolean the
 * composer needs to decide whether to close.
 */
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAdventure } from "@/contexts/AdventureContext";
import { getCurrentUser } from "@/utils/auth";
import { hasUnread } from "@/utils/diaryValidation";
import {
  createEntry,
  deleteEntry,
  listEntries,
  loadDiarySeenAt,
  markDiarySeen,
  toggleReaction,
  updateEntry,
} from "@/utils/diary";
import type { DiaryEntryDraft, ReactionKey } from "@/types/diary";
import { supabase } from "@/utils/supabaseClient";
import { notifyPartnerOfEntry } from "@/utils/pushSupport";

export const diaryKeys = {
  all: ["diary"] as const,
  entries: ["diary", "entries"] as const,
  seenAt: ["diary", "seen-at"] as const,
  user: ["diary", "user"] as const,
};

/**
 * Two minutes. The nav bar mounts this on every page, so a zero stale time
 * would mean a diary read per navigation; two minutes is short enough that a
 * partner's entry lights the dot on the next page change, and every write here
 * invalidates the key anyway.
 */
const STALE_MS = 2 * 60 * 1000;

/**
 * The signed-in user's id. `getCurrentUser` is a network call in supabase-js,
 * so it is cached under its own key rather than re-run on every nav render.
 * `?? null` because react-query v5 rejects an `undefined` query result.
 */
const useCurrentUserId = () =>
  useQuery({
    queryKey: diaryKeys.user,
    queryFn: async (): Promise<string | null> => (await getCurrentUser())?.id ?? null,
    staleTime: STALE_MS,
  });

const useEntriesQuery = () =>
  useQuery({
    queryKey: diaryKeys.entries,
    queryFn: listEntries,
    staleTime: STALE_MS,
  });

/**
 * The diary page's one hook: the feed, who is reading it, and the four writes.
 *
 * Every mutation resolves to a boolean — true means the row changed, so the
 * composer may close. A `null`/`false` from the util layer (invalid draft, RLS
 * refusal on someone else's entry, signed out) leaves the composer open with
 * the user's writing still in it.
 */
export const useDiary = () => {
  const queryClient = useQueryClient();
  // Link state is already resolved once for the whole app; re-querying
  // `profiles.couple_id` here would be a second answer to a settled question.
  const { isLinked } = useAdventure();
  const { data: currentUserId = null } = useCurrentUserId();
  const { data: entries = [], isLoading, error } = useEntriesQuery();

  const invalidateEntries = useCallback(
    () => queryClient.invalidateQueries({ queryKey: diaryKeys.entries }),
    [queryClient],
  );

  const create = useMutation({
    mutationFn: ({ draft, files }: { draft: DiaryEntryDraft; files: File[] }) =>
      createEntry(draft, files),
    // The util returns null instead of throwing, so success is not the same as
    // "it worked" — refetch only when a row actually came back.
    onSuccess: (entry) => {
      if (!entry) return;
      void invalidateEntries();
      // Buzz the partner's phone. Fire and forget: the page is already saved.
      void notifyPartnerOfEntry(
        entry,
        supabase ? (name, opts) => supabase!.functions.invoke(name, opts as { body: Record<string, unknown> }) : null,
      );
    },
  });

  const update = useMutation({
    mutationFn: ({
      id,
      draft,
      files,
      removedPhotoUrls,
    }: {
      id: string;
      draft: DiaryEntryDraft;
      files: File[];
      removedPhotoUrls: string[];
    }) => updateEntry(id, draft, files, removedPhotoUrls),
    onSuccess: (entry) => {
      if (entry) void invalidateEntries();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteEntry(id),
    onSuccess: (ok) => {
      if (ok) void invalidateEntries();
    },
  });

  const react = useMutation({
    mutationFn: ({ entryId, key }: { entryId: string; key: ReactionKey }) =>
      toggleReaction(entryId, key),
    onSuccess: (ok) => {
      if (ok) void invalidateEntries();
    },
  });

  const createMutate = create.mutateAsync;
  const updateMutate = update.mutateAsync;
  const removeMutate = remove.mutateAsync;
  const reactMutate = react.mutateAsync;

  const createEntryFn = useCallback(
    async (draft: DiaryEntryDraft, files: File[] = []): Promise<boolean> => {
      try {
        return (await createMutate({ draft, files })) !== null;
      } catch (err) {
        console.error("Error creating diary entry:", err);
        return false;
      }
    },
    [createMutate],
  );

  const updateEntryFn = useCallback(
    async (
      id: string,
      draft: DiaryEntryDraft,
      files: File[] = [],
      removedPhotoUrls: string[] = [],
    ): Promise<boolean> => {
      try {
        return (await updateMutate({ id, draft, files, removedPhotoUrls })) !== null;
      } catch (err) {
        console.error("Error updating diary entry:", err);
        return false;
      }
    },
    [updateMutate],
  );

  const deleteEntryFn = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        return await removeMutate(id);
      } catch (err) {
        console.error("Error deleting diary entry:", err);
        return false;
      }
    },
    [removeMutate],
  );

  const toggleReactionFn = useCallback(
    async (entryId: string, key: ReactionKey): Promise<void> => {
      try {
        await reactMutate({ entryId, key });
      } catch (err) {
        console.error("Error toggling diary reaction:", err);
      }
    },
    [reactMutate],
  );

  return {
    entries,
    isLoading,
    error: (error as Error) ?? null,
    currentUserId,
    isLinked,
    createEntry: createEntryFn,
    updateEntry: updateEntryFn,
    deleteEntry: deleteEntryFn,
    toggleReaction: toggleReactionFn,
    // Reactions are excluded on purpose: tapping a heart must not put the
    // composer's save button into a pending state.
    isSaving: create.isPending || update.isPending || remove.isPending,
  };
};

/**
 * The rose dot on the nav item, plus the stamp that clears it.
 *
 * Cheap enough to call on every page: the entries read shares its key with
 * `useDiary`, so on the diary page itself it is the same query, and the seen-at
 * read is a single column off the caller's own profile row.
 *
 * `markSeen` is a plain fire-and-forget rather than a `useMutation` so its
 * identity never changes — the diary page calls it from a mount effect, and an
 * identity that churned per render would turn that effect into a loop.
 */
export const useDiaryUnread = () => {
  const queryClient = useQueryClient();
  const { data: currentUserId = null } = useCurrentUserId();
  const { data: entries = [] } = useEntriesQuery();
  const { data: seenAt = null } = useQuery({
    queryKey: diaryKeys.seenAt,
    queryFn: loadDiarySeenAt,
    staleTime: STALE_MS,
  });

  const markSeen = useCallback(() => {
    void markDiarySeen().then(() =>
      queryClient.invalidateQueries({ queryKey: diaryKeys.seenAt }),
    );
  }, [queryClient]);

  return {
    // Signed out there is no "someone else", so there is nothing to be unread.
    hasUnread: currentUserId ? hasUnread(entries, seenAt, currentUserId) : false,
    markSeen,
  };
};
