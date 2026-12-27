import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/utils/supabaseClient";
import { SIGNED_URL_TTL_SECONDS } from "@/utils/signedPhoto";
import { signCafePhoto } from "@/utils/cafePhoto";

/**
 * A signed URL for a cafe's own photo (stamp-photos is private). Re-signed a
 * little before the 1-hour URL expires. `data` is undefined while signing.
 */
export const useSignedCafePhoto = (stored: string | null | undefined) =>
  useQuery({
    queryKey: ["cafes", "signed-photo", stored],
    queryFn: () => signCafePhoto(supabase, stored),
    enabled: Boolean(stored),
    staleTime: (SIGNED_URL_TTL_SECONDS - 120) * 1000,
    refetchInterval: (SIGNED_URL_TTL_SECONDS - 120) * 1000,
    retry: 1,
  });
