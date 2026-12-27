import { useEffect, useState } from "react";
import { useAdventure } from "@/contexts/AdventureContext";
import { getCurrentSession } from "@/utils/auth";
import { supabase } from "@/utils/supabaseClient";
import {
  HERO_DEFAULTS,
  loadHeroCopy,
  readCachedHero,
  resolveHeroCopy,
  writeCachedHero,
  type HeroCopy,
} from "@/utils/heroCopy";

/** Longest a first visit waits for the saved words before showing the originals. */
const MAX_WAIT_MS = 3000;

/**
 * The main page's header words for whoever is signed in: their couple's own,
 * or the originals. `null` until that's known, so the page keeps the space
 * empty rather than flash the wrong words.
 */
export const useHeroCopy = (): HeroCopy | null => {
  const { user } = useAdventure();
  const [copy, setCopy] = useState<HeroCopy | null>(null);

  useEffect(() => {
    let cancelled = false;
    const show = (next: HeroCopy) => {
      if (!cancelled) setCopy(next);
    };
    const giveUp = () => {
      if (!cancelled) setCopy((current) => current ?? HERO_DEFAULTS);
    };
    const timer = setTimeout(giveUp, MAX_WAIT_MS);

    const run = async () => {
      // The context's user starts empty while sign-in is being restored, so
      // ask the stored session, which knows straight away.
      const userId = user?.id ?? (await getCurrentSession())?.user.id;
      if (!userId) return show(HERO_DEFAULTS);

      const cached = readCachedHero(localStorage, userId);
      if (cached) show(cached);

      const result = await loadHeroCopy(supabase);
      if (result.ok) {
        writeCachedHero(localStorage, userId, result.saved);
        show(resolveHeroCopy(result.saved));
      } else if (!cached) {
        show(HERO_DEFAULTS);
      }
    };
    void run().finally(() => clearTimeout(timer));

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user?.id]);

  return copy;
};
