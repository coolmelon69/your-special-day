/** React-Query wrapper around `src/utils/postcards.ts`, shared by the diary and
 *  the admin page so a card added in one shows up in the other. */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listHiddenDesigns, listPhotoDesigns, loadCardNames } from "@/utils/postcards";
import type { PostcardDesign } from "@/types/postcard";

const KEY = ["postcards"] as const;

/** Half the life of a signed picture link, so a cached one is never near its end. */
const DESIGNS_STALE_MS = 30 * 60 * 1000;

const NO_DESIGNS: PostcardDesign[] = [];
const NO_KEYS: string[] = [];
const NO_NAMES: Record<string, string> = {};

export const usePostcards = () => {
  const queryClient = useQueryClient();
  const designs = useQuery({ queryKey: [...KEY, "designs"], queryFn: listPhotoDesigns, staleTime: DESIGNS_STALE_MS, refetchInterval: 50 * 60 * 1000 });
  const hidden = useQuery({ queryKey: [...KEY, "hidden"], queryFn: listHiddenDesigns, staleTime: 2 * 60 * 1000 });
  const names = useQuery({ queryKey: [...KEY, "names"], queryFn: loadCardNames, staleTime: DESIGNS_STALE_MS });

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: KEY }), [queryClient]);

  return {
    photoDesigns: designs.data ?? NO_DESIGNS,
    hidden: hidden.data ?? NO_KEYS,
    names: names.data ?? NO_NAMES,
    /** Until this settles, a card made from a photo can't be told from a missing one. */
    isLoading: designs.isLoading,
    refresh,
  };
};
