import { useQuery } from "@tanstack/react-query";
import { fetchPlacePhoto, type PlacePhoto } from "@/utils/cafePlaces";
import { supabase } from "@/utils/supabaseClient";

/**
 * The photo for a linked place, looked up through places-proxy.
 *
 * One Google call per place per half hour in a tab: a leaderboard scroll costs
 * nothing after first paint. Google's photo links are short-lived, so an older
 * one is looked up again when the photo is next put on screen, but not every
 * time the tab regains focus. Nothing is persisted to storage: place IDs may be
 * kept indefinitely, photo content may not.
 *
 * `retry: false` because the interesting failures here (signed out, over the
 * daily limit, key not set) do not get better on a second attempt.
 */
export const useGooglePlacePhoto = (placeId: string | null | undefined) =>
  useQuery({
    queryKey: ["gmaps", "photo", placeId],
    queryFn: (): Promise<PlacePhoto | null> => fetchPlacePhoto(supabase, placeId as string),
    enabled: Boolean(placeId),
    staleTime: 30 * 60 * 1000,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
