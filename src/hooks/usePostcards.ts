/** React-Query wrapper around `src/utils/postcards.ts`, shared by the diary and
 *  the admin page so a card added in one shows up in the other. Kept per
 *  account, and not read until someone is signed in: see `useAccountQueries`. */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccountQueries } from "@/hooks/useSignedInUser";
import { listHiddenDesigns, listPhotoDesigns, loadCardNames } from "@/utils/postcards";
import type { PostcardDesign } from "@/types/postcard";

const ROOT = "postcards";

/** Half the life of a signed picture link, so a cached one is never near its end. */
const DESIGNS_STALE_MS = 30 * 60 * 1000;

const NO_DESIGNS: PostcardDesign[] = [];
const NO_KEYS: string[] = [];
const NO_NAMES: Record<string, string> = {};

export const usePostcards = () => {
  const queryClient = useQueryClient();
  const { id: userId } = useAccountQueries(ROOT);
  const enabled = !!userId;
  const designs = useQuery({ queryKey: [ROOT, userId, "designs"], queryFn: () => listPhotoDesigns(userId!), enabled, staleTime: DESIGNS_STALE_MS, refetchInterval: 50 * 60 * 1000 });
  const hidden = useQuery({ queryKey: [ROOT, userId, "hidden"], queryFn: listHiddenDesigns, enabled, staleTime: 2 * 60 * 1000 });
  const names = useQuery({ queryKey: [ROOT, userId, "names"], queryFn: loadCardNames, enabled, staleTime: DESIGNS_STALE_MS });

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: [ROOT] }), [queryClient]);

  return {
    photoDesigns: designs.data ?? NO_DESIGNS,
    hidden: hidden.data ?? NO_KEYS,
    names: names.data ?? NO_NAMES,
    /** Until this settles, a card made from a photo can't be told from a missing one. */
    isLoading: designs.isLoading,
    refresh,
  };
};
